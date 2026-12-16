import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, migrateLegacyPageBindings, REAL_PILOT_PAGE_NAME, seedPilotWorkspaceForUser } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signJwt,
  verifyJwt,
  encryptToken,
  decryptToken,
  maskTokenHint,
  JwtPayload
} from './server/security.ts';
import { runAtharVerify } from './server/verifier.ts';
import { executeScheduleItem, getWorkspaceTodayStartIso, runDueSchedulesTick } from './server/publisher.ts';
import { AUTHENTIC_SEED_CONTENT } from './server/seedData.ts';

initDatabase();

interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
  workspace?: {
    id: string;
    owner_user_id: string;
    name: string;
    deceased_name: string;
    dedication_note: string;
    contact_email: string;
    timezone: string;
    engine_status: string;
    daily_post_limit: number;
    created_at: string;
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول' });
    return;
  }
  const userRow = db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(payload.sub) as
    | { id: string; is_active: number }
    | undefined;
  if (!userRow || !userRow.is_active) {
    res.status(401).json({ error: 'الحساب غير نشط أو غير موجود' });
    return;
  }
  req.user = payload;
  next();
}

function requireWorkspaceOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { workspaceId } = req.params;
  if (!workspaceId || !req.user) {
    res.status(400).json({ error: 'معرف مساحة العمل غير صالح' });
    return;
  }
  const ws = db
    .prepare('SELECT * FROM workspaces WHERE id = ? AND owner_user_id = ?')
    .get(workspaceId, req.user.sub) as AuthenticatedRequest['workspace'] | undefined;
  if (!ws) {
    res.status(404).json({ error: 'مساحة العمل غير موجودة أو لا تملك صلاحية الوصول إليها' });
    return;
  }
  req.workspace = ws;
  next();
}

function escapeCsvField(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // Public Health Endpoint
  app.get('/api/v1/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        status: 'ok',
        database: 'connected',
        ai_provider: process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : 'rule_engine'),
        storage_provider: process.env.STORAGE_PROVIDER || 'local',
        meta_graph_version: process.env.META_GRAPH_API_VERSION || 'v21.0',
        scheduler: 'active'
      });
    } catch {
      res.status(500).json({ status: 'error', database: 'disconnected' });
    }
  });

  // Auth Status (checks if first-run setup is needed)
  app.get('/api/v1/auth/status', (_req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    res.json({ needsSetup: countRow.cnt === 0 });
  });

  // Register (creates user + seeds default pilot workspace "أثر طيب | لا ينقطع")
  app.post('/api/v1/auth/register', (req, res) => {
    const { full_name, email, password } = req.body as {
      full_name?: string;
      email?: string;
      password?: string;
    };

    const cleanName = (full_name || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = password || '';

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح' });
      return;
    }
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'يجب أن تكون كلمة المرور 6 أحرف على الأقل' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'هذا البريد الإلكتروني مسجل مسبقاً' });
      return;
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(cleanPassword);

    db.prepare(`
      INSERT INTO users (id, full_name, email, password_hash, is_active, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(userId, cleanName, cleanEmail, passwordHash, now);

    const pilotWorkspaceId = seedPilotWorkspaceForUser(userId, cleanEmail);
    const token = signJwt({ sub: userId, email: cleanEmail, name: cleanName });
    const workspaces = db.prepare('SELECT * FROM workspaces WHERE owner_user_id = ? ORDER BY created_at ASC').all(userId);

    res.status(201).json({
      access_token: token,
      user: { id: userId, full_name: cleanName, email: cleanEmail },
      workspaces,
      active_workspace_id: pilotWorkspaceId
    });
  });

  // Login
  app.post('/api/v1/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPassword = password || '';

    const user = db
      .prepare('SELECT id, full_name, email, password_hash, is_active FROM users WHERE email = ?')
      .get(cleanEmail) as
      | { id: string; full_name: string; email: string; password_hash: string; is_active: number }
      | undefined;

    if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
      res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
      return;
    }
    if (!user.is_active) {
      res.status(403).json({ error: 'هذا الحساب موقوف حالياً' });
      return;
    }

    const token = signJwt({ sub: user.id, email: user.email, name: user.full_name });
    const workspaces = db.prepare('SELECT * FROM workspaces WHERE owner_user_id = ? ORDER BY created_at ASC').all(user.id) as Array<{ id: string }>;

    res.json({
      access_token: token,
      user: { id: user.id, full_name: user.full_name, email: user.email },
      workspaces,
      active_workspace_id: workspaces[0]?.id || null
    });
  });

  // Current User
  app.get('/api/v1/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const workspaces = db
      .prepare('SELECT * FROM workspaces WHERE owner_user_id = ? ORDER BY created_at ASC')
      .all(req.user!.sub);
    res.json({
      user: { id: req.user!.sub, full_name: req.user!.name, email: req.user!.email },
      workspaces
    });
  });

  // List & Create Workspaces
  app.get('/api/v1/workspaces', requireAuth, (req: AuthenticatedRequest, res) => {
    const workspaces = db
      .prepare('SELECT * FROM workspaces WHERE owner_user_id = ? ORDER BY created_at ASC')
      .all(req.user!.sub);
    res.json({ workspaces });
  });

  app.post('/api/v1/workspaces', requireAuth, (req: AuthenticatedRequest, res) => {
    const { name, deceased_name, dedication_note, contact_email, timezone, daily_post_limit, seed_starter_content } = req.body as {
      name?: string;
      deceased_name?: string;
      dedication_note?: string;
      contact_email?: string;
      timezone?: string;
      daily_post_limit?: number;
      seed_starter_content?: boolean;
    };

    const wsName = (name || '').trim();
    if (wsName.length < 2) {
      res.status(422).json({ error: 'يرجى إدخال اسم المساحة (حرفان على الأقل)' });
      return;
    }

    const cleanDeceased = (deceased_name || '').trim().slice(0, 180);
    const cleanEmail = (contact_email || '').trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(422).json({ error: 'صيغة البريد الإلكتروني غير صحيحة' });
      return;
    }

    const wsId = crypto.randomUUID();
    const now = new Date().toISOString();
    const limit = Math.min(50, Math.max(1, Number(daily_post_limit) || 6));
    const defaultNote = cleanDeceased
      ? `صدقة جارية على روح ${cleanDeceased} — اللهم اغفر له وارحمه واجعل هذا العمل خالصاً لوجهك الكريم`
      : 'صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع';

    db.prepare(`
      INSERT INTO workspaces (id, owner_user_id, name, deceased_name, dedication_note, contact_email, timezone, engine_status, daily_post_limit, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?)
    `).run(
      wsId,
      req.user!.sub,
      wsName,
      cleanDeceased,
      (dedication_note || '').trim() || defaultNote,
      cleanEmail || req.user!.email,
      (timezone || 'Asia/Aden').trim(),
      limit,
      now
    );

    if (seed_starter_content) {
      const insContent = db.prepare(`
        INSERT INTO content_library (id, workspace_id, category, title, body_text, source_reference, hadith_grade, tags, verification_status, publish_count, last_published_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
      `);
      const insLog = db.prepare(`
        INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
        VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
      `);
      AUTHENTIC_SEED_CONTENT.slice(0, 8).forEach((item) => {
        const cid = crypto.randomUUID();
        insContent.run(
          cid,
          wsId,
          item.category,
          item.title,
          item.body_text,
          item.source_reference,
          item.hadith_grade,
          item.tags,
          item.verification_status,
          now
        );
        insLog.run(
          crypto.randomUUID(),
          wsId,
          cid,
          item.verification_status,
          JSON.stringify(item.reasons),
          item.reviewer_notes,
          now
        );
      });
    }

    const workspace = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(wsId);
    res.status(201).json({ workspace });
  });

  function updateWorkspaceSettingsHandler(req: AuthenticatedRequest, res: Response) {
    const {
      name,
      deceased_name,
      dedication_note,
      contact_email,
      update_account_email,
      timezone,
      daily_post_limit,
      engine_status
    } = req.body as {
      name?: string;
      deceased_name?: string;
      dedication_note?: string;
      contact_email?: string;
      update_account_email?: boolean;
      timezone?: string;
      daily_post_limit?: number;
      engine_status?: 'running' | 'paused' | 'stopped';
    };

    const ws = req.workspace!;
    const updatedName = name !== undefined ? name.trim() : ws.name;
    if (updatedName.length < 2 || updatedName.length > 180) {
      res.status(422).json({ error: 'يرجى إدخال اسم المساحة (من حرفين إلى 180 حرفاً)' });
      return;
    }

    const updatedDeceased = deceased_name !== undefined ? deceased_name.trim().slice(0, 180) : (ws.deceased_name || '');
    const updatedNote = dedication_note !== undefined ? dedication_note.trim() : (ws.dedication_note || '');
    const updatedEmail = contact_email !== undefined ? contact_email.trim().toLowerCase() : (ws.contact_email || '');

    if (updatedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updatedEmail)) {
      res.status(422).json({ error: 'صيغة البريد الإلكتروني غير صحيحة' });
      return;
    }

    let nextUserEmail = req.user!.email;
    let nextToken: string | undefined;
    if (update_account_email && updatedEmail && updatedEmail !== req.user!.email) {
      const conflict = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(updatedEmail, req.user!.sub);
      if (conflict) {
        res.status(409).json({ error: 'هذا البريد الإلكتروني مستخدم لحساب آخر' });
        return;
      }
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(updatedEmail, req.user!.sub);
      nextUserEmail = updatedEmail;
      nextToken = signJwt({ sub: req.user!.sub, email: nextUserEmail, name: req.user!.name });
    }

    const updatedTz = (timezone ?? ws.timezone).trim() || 'Asia/Aden';
    const updatedLimit = Math.min(50, Math.max(1, Number(daily_post_limit ?? ws.daily_post_limit) || 6));
    const allowedEngine = new Set(['running', 'paused', 'stopped']);
    const updatedEngine = engine_status && allowedEngine.has(engine_status) ? engine_status : ws.engine_status;

    db.prepare(`
      UPDATE workspaces
      SET name = ?, deceased_name = ?, dedication_note = ?, contact_email = ?, timezone = ?, daily_post_limit = ?, engine_status = ?
      WHERE id = ?
    `).run(updatedName, updatedDeceased, updatedNote, updatedEmail, updatedTz, updatedLimit, updatedEngine, ws.id);

    const refreshed = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(ws.id);
    res.json({
      saved: true,
      message: 'تم حفظ بيانات المساحة والإعدادات بنجاح في قاعدة البيانات السحابية',
      workspace: refreshed,
      user: { id: req.user!.sub, full_name: req.user!.name, email: nextUserEmail },
      ...(nextToken ? { access_token: nextToken } : {})
    });
  }

  app.patch('/api/v1/workspaces/:workspaceId', requireAuth, requireWorkspaceOwner, updateWorkspaceSettingsHandler);
  app.put('/api/v1/workspaces/:workspaceId', requireAuth, requireWorkspaceOwner, updateWorkspaceSettingsHandler);
  app.patch('/api/v1/workspaces/:workspaceId/settings', requireAuth, requireWorkspaceOwner, updateWorkspaceSettingsHandler);
  app.put('/api/v1/workspaces/:workspaceId/settings', requireAuth, requireWorkspaceOwner, updateWorkspaceSettingsHandler);
  app.post('/api/v1/workspaces/:workspaceId/settings', requireAuth, requireWorkspaceOwner, updateWorkspaceSettingsHandler);

  // 1. Dashboard & Engine Control
  app.get('/api/v1/workspaces/:workspaceId/dashboard', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);

    const totalLibrary = (db.prepare('SELECT COUNT(*) AS cnt FROM content_library WHERE workspace_id = ?').get(wsId) as { cnt: number }).cnt;
    const verifiedCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM content_library WHERE workspace_id = ? AND verification_status = 'verified'`).get(wsId) as { cnt: number }).cnt;
    const needsReviewCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM content_library WHERE workspace_id = ? AND verification_status = 'needs_review'`).get(wsId) as { cnt: number }).cnt;
    const rejectedCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM content_library WHERE workspace_id = ? AND verification_status = 'rejected'`).get(wsId) as { cnt: number }).cnt;

    const scheduledCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM publish_schedule WHERE workspace_id = ? AND status = 'pending'`).get(wsId) as { cnt: number }).cnt;
    const publishedCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM publish_logs WHERE workspace_id = ? AND status = 'success'`).get(wsId) as { cnt: number }).cnt;
    const failedCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM publish_logs WHERE workspace_id = ? AND status = 'failed'`).get(wsId) as { cnt: number }).cnt;
    const connectedPages = (db.prepare(`SELECT COUNT(*) AS cnt FROM social_accounts WHERE workspace_id = ? AND connection_status = 'connected'`).get(wsId) as { cnt: number }).cnt;

    const todayStartIso = getWorkspaceTodayStartIso(req.workspace!.timezone);
    const publishedToday = (
      db.prepare(`SELECT COUNT(*) AS cnt FROM publish_logs WHERE workspace_id = ? AND status = 'success' AND published_at >= ?`)
        .get(wsId, todayStartIso) as { cnt: number }
    ).cnt;

    const lastPublishRow = db
      .prepare(`SELECT published_at, status, platform_post_id FROM publish_logs WHERE workspace_id = ? ORDER BY published_at DESC LIMIT 1`)
      .get(wsId) as { published_at: string; status: string; platform_post_id: string } | undefined;

    const categories = db
      .prepare(`SELECT category, COUNT(*) AS count FROM content_library WHERE workspace_id = ? GROUP BY category`)
      .all(wsId);

    const recentLogs = db
      .prepare(`
        SELECT pl.*, sa.page_name, sa.platform
        FROM publish_logs pl
        LEFT JOIN social_accounts sa ON sa.id = pl.social_account_id
        WHERE pl.workspace_id = ?
        ORDER BY pl.published_at DESC
        LIMIT 8
      `)
      .all(wsId);

    res.json({
      workspace: req.workspace,
      kpis: {
        total_library: totalLibrary,
        verified_count: verifiedCount,
        needs_review_count: needsReviewCount,
        rejected_count: rejectedCount,
        scheduled_count: scheduledCount,
        published_count: publishedCount,
        failed_count: failedCount,
        connected_pages: connectedPages,
        published_today: publishedToday,
        daily_post_limit: req.workspace!.daily_post_limit,
        last_published_at: lastPublishRow?.published_at || null
      },
      health: {
        engine: req.workspace!.engine_status,
        facebook_connected: connectedPages > 0,
        database: 'connected',
        scheduler: 'active',
        ai_verifier: process.env.GEMINI_API_KEY ? 'gemini-4-hydrogen' : 'rule_engine'
      },
      categories,
      recent_logs: recentLogs
    });
  });

  app.post('/api/v1/workspaces/:workspaceId/engine/:action', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { action } = req.params;

    if (action === 'start' || action === 'resume') {
      db.prepare(`UPDATE workspaces SET engine_status = 'running' WHERE id = ?`).run(wsId);
      await runDueSchedulesTick();
      res.json({ engine_status: 'running', message: 'تم تشغيل محرك النشر الآلي بنجاح' });
      return;
    }
    if (action === 'pause') {
      db.prepare(`UPDATE workspaces SET engine_status = 'paused' WHERE id = ?`).run(wsId);
      res.json({ engine_status: 'paused', message: 'تم إيقاف المحرك مؤقتاً' });
      return;
    }
    if (action === 'stop') {
      db.prepare(`UPDATE workspaces SET engine_status = 'stopped' WHERE id = ?`).run(wsId);
      res.json({ engine_status: 'stopped', message: 'تم إيقاف محرك النشر بالكامل' });
      return;
    }
    if (action === 'retry_failed') {
      const failedRows = db
        .prepare(`SELECT id FROM publish_schedule WHERE workspace_id = ? AND status = 'failed'`)
        .all(wsId) as Array<{ id: string }>;

      let retried = 0;
      let succeeded = 0;
      for (const row of failedRows) {
        retried++;
        db.prepare(`UPDATE publish_schedule SET status = 'pending' WHERE id = ?`).run(row.id);
        const result = await executeScheduleItem(row.id, true);
        if (result.success) succeeded++;
      }
      res.json({
        retried,
        succeeded,
        message: retried === 0 ? 'لا توجد مهام فاشلة لإعادة المحاولة' : `تمت إعادة محاولة ${retried} مهمة ونجح ${succeeded}`
      });
      return;
    }

    res.status(400).json({ error: 'أمر المحرك غير معروف' });
  });

  // 2. Content Library CRUD & Bulk Import
  app.get('/api/v1/workspaces/:workspaceId/content', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { category, status, q } = req.query as { category?: string; status?: string; q?: string };

    const clauses: string[] = ['workspace_id = ?'];
    const params: string[] = [wsId];

    if (category && category !== 'all') {
      clauses.push('category = ?');
      params.push(category);
    }
    if (status && status !== 'all') {
      clauses.push('verification_status = ?');
      params.push(status);
    }
    if (q && q.trim()) {
      clauses.push('(title LIKE ? OR body_text LIKE ? OR source_reference LIKE ? OR tags LIKE ?)');
      const pattern = `%${q.trim()}%`;
      params.push(pattern, pattern, pattern, pattern);
    }

    const items = db
      .prepare(`SELECT * FROM content_library WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC`)
      .all(...params);
    res.json({ items });
  });

  app.post('/api/v1/workspaces/:workspaceId/content', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { category, title, body_text, source_reference, hadith_grade, tags } = req.body as {
      category?: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
      title?: string;
      body_text?: string;
      source_reference?: string;
      hadith_grade?: string;
      tags?: string;
    };

    const allowedCats = new Set(['quran', 'hadith', 'athkar_dua', 'sermon_quote', 'general']);
    const cleanCat = category && allowedCats.has(category) ? category : 'general';
    const cleanTitle = (title || '').trim();
    const cleanBody = (body_text || '').trim();
    const cleanRef = (source_reference || '').trim();
    const cleanGrade = (hadith_grade || '').trim();
    const cleanTags = (tags || '').trim();

    if (!cleanTitle || cleanBody.length < 5) {
      res.status(400).json({ error: 'يرجى إدخال عنوان المحتوى ونصه الكامل' });
      return;
    }

    const verifyResult = await runAtharVerify({
      category: cleanCat,
      title: cleanTitle,
      body_text: cleanBody,
      source_reference: cleanRef,
      hadith_grade: cleanGrade
    });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO content_library (id, workspace_id, category, title, body_text, source_reference, hadith_grade, tags, verification_status, publish_count, last_published_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
    `).run(id, wsId, cleanCat, cleanTitle, cleanBody, cleanRef, cleanGrade, cleanTags, verifyResult.status, now);

    db.prepare(`
      INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
      VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
    `).run(crypto.randomUUID(), wsId, id, verifyResult.status, JSON.stringify(verifyResult.reasons), verifyResult.notes, now);

    const created = db.prepare('SELECT * FROM content_library WHERE id = ?').get(id);
    res.status(201).json({ item: created, verification: verifyResult });
  });

  app.post('/api/v1/workspaces/:workspaceId/content/import', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { items } = req.body as {
      items?: Array<{
        category?: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
        title?: string;
        body_text?: string;
        source_reference?: string;
        hadith_grade?: string;
        tags?: string;
      }>;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'لم يتم إرسال عناصر صالحة للاستيراد' });
      return;
    }

    const allowedCats = new Set(['quran', 'hadith', 'athkar_dua', 'sermon_quote', 'general']);
    const imported: unknown[] = [];

    for (const raw of items.slice(0, 50)) {
      const bodyText = (raw.body_text || '').trim();
      if (bodyText.length < 5) continue;
      const cat = raw.category && allowedCats.has(raw.category) ? raw.category : 'general';
      const title = (raw.title || bodyText.slice(0, 42)).trim();
      const ref = (raw.source_reference || '').trim();
      const grade = (raw.hadith_grade || '').trim();
      const tags = (raw.tags || '').trim();

      const verif = await runAtharVerify({
        category: cat,
        title,
        body_text: bodyText,
        source_reference: ref,
        hadith_grade: grade
      });

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO content_library (id, workspace_id, category, title, body_text, source_reference, hadith_grade, tags, verification_status, publish_count, last_published_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)
      `).run(id, wsId, cat, title, bodyText, ref, grade, tags, verif.status, now);

      db.prepare(`
        INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
        VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
      `).run(crypto.randomUUID(), wsId, id, verif.status, JSON.stringify(verif.reasons), verif.notes, now);

      imported.push(db.prepare('SELECT * FROM content_library WHERE id = ?').get(id));
    }

    res.status(201).json({ imported_count: imported.length, items: imported });
  });

  app.patch('/api/v1/workspaces/:workspaceId/content/:contentId', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { contentId } = req.params;
    const existing = db
      .prepare('SELECT * FROM content_library WHERE id = ? AND workspace_id = ?')
      .get(contentId, wsId) as
      | {
          id: string;
          category: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
          title: string;
          body_text: string;
          source_reference: string;
          hadith_grade: string;
          tags: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'العنصر غير موجود في مكتبة هذه المساحة' });
      return;
    }

    const body = req.body as Partial<typeof existing>;
    const nextCat = body.category || existing.category;
    const nextTitle = (body.title ?? existing.title).trim();
    const nextBody = (body.body_text ?? existing.body_text).trim();
    const nextRef = (body.source_reference ?? existing.source_reference).trim();
    const nextGrade = (body.hadith_grade ?? existing.hadith_grade).trim();
    const nextTags = (body.tags ?? existing.tags).trim();

    const verif = await runAtharVerify({
      category: nextCat,
      title: nextTitle,
      body_text: nextBody,
      source_reference: nextRef,
      hadith_grade: nextGrade
    });

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE content_library
      SET category = ?, title = ?, body_text = ?, source_reference = ?, hadith_grade = ?, tags = ?, verification_status = ?
      WHERE id = ? AND workspace_id = ?
    `).run(nextCat, nextTitle, nextBody, nextRef, nextGrade, nextTags, verif.status, contentId, wsId);

    db.prepare(`
      INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
      VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
    `).run(crypto.randomUUID(), wsId, contentId, verif.status, JSON.stringify(verif.reasons), verif.notes, now);

    const updated = db.prepare('SELECT * FROM content_library WHERE id = ?').get(contentId);
    res.json({ item: updated, verification: verif });
  });

  app.delete('/api/v1/workspaces/:workspaceId/content/:contentId', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { contentId } = req.params;
    const result = db.prepare('DELETE FROM content_library WHERE id = ? AND workspace_id = ?').run(contentId, wsId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'العنصر غير موجود' });
      return;
    }
    res.json({ deleted: true });
  });

  // 3. ATHAR VERIFY Endpoints
  app.post('/api/v1/workspaces/:workspaceId/verify/check', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { content_id, category, title, body_text, source_reference, hadith_grade } = req.body as {
      content_id?: string;
      category?: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
      title?: string;
      body_text?: string;
      source_reference?: string;
      hadith_grade?: string;
    };

    if (content_id) {
      const existing = db
        .prepare('SELECT * FROM content_library WHERE id = ? AND workspace_id = ?')
        .get(content_id, wsId) as
        | {
            id: string;
            category: 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
            title: string;
            body_text: string;
            source_reference: string;
            hadith_grade: string;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'العنصر غير موجود' });
        return;
      }

      const result = await runAtharVerify(existing);
      const now = new Date().toISOString();
      db.prepare('UPDATE content_library SET verification_status = ? WHERE id = ?').run(result.status, existing.id);
      db.prepare(`
        INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
        VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
      `).run(crypto.randomUUID(), wsId, existing.id, result.status, JSON.stringify(result.reasons), result.notes, now);

      res.json({ content_id: existing.id, verification: result });
      return;
    }

    const result = await runAtharVerify({
      category: category || 'general',
      title: (title || '').trim(),
      body_text: (body_text || '').trim(),
      source_reference: (source_reference || '').trim(),
      hadith_grade: (hadith_grade || '').trim()
    });
    res.json({ verification: result });
  });

  app.post('/api/v1/workspaces/:workspaceId/verify/:contentId/decision', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { contentId } = req.params;
    const { status, reviewer_notes } = req.body as { status?: string; reviewer_notes?: string };

    if (status !== 'verified' && status !== 'rejected' && status !== 'needs_review') {
      res.status(400).json({ error: 'حالة الاعتماد غير صالحة' });
      return;
    }

    const existing = db.prepare('SELECT id FROM content_library WHERE id = ? AND workspace_id = ?').get(contentId, wsId);
    if (!existing) {
      res.status(404).json({ error: 'العنصر غير موجود' });
      return;
    }

    const now = new Date().toISOString();
    const notes = (reviewer_notes || (status === 'verified' ? 'اعتماد بشري بعد المراجعة الشرعية' : 'رفض بشري للمحتوى')).trim();
    const reasons = [status === 'verified' ? 'تمت المراجعة البشرية والاعتماد للنشر الآلي' : 'تم الرفض من قبل المشرف ومنع النشر'];

    db.prepare('UPDATE content_library SET verification_status = ? WHERE id = ? AND workspace_id = ?').run(status, contentId, wsId);
    db.prepare(`
      INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
      VALUES (?, ?, ?, 'human_reviewer', ?, ?, ?, ?)
    `).run(crypto.randomUUID(), wsId, contentId, status, JSON.stringify(reasons), notes, now);

    const updated = db.prepare('SELECT * FROM content_library WHERE id = ?').get(contentId);
    res.json({ item: updated });
  });

  app.get('/api/v1/workspaces/:workspaceId/verify/logs', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const logs = db
      .prepare(`
        SELECT vl.*, cl.title AS content_title, cl.category AS content_category
        FROM verification_logs vl
        LEFT JOIN content_library cl ON cl.id = vl.content_id
        WHERE vl.workspace_id = ?
        ORDER BY vl.created_at DESC
        LIMIT 50
      `)
      .all(wsId);
    res.json({ logs });
  });

  // 4. Card Designs
  app.get('/api/v1/workspaces/:workspaceId/cards', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const cards = db
      .prepare(`
        SELECT cd.*, cl.title AS content_title
        FROM card_designs cd
        LEFT JOIN content_library cl ON cl.id = cd.content_id
        WHERE cd.workspace_id = ?
        ORDER BY cd.created_at DESC
        LIMIT 30
      `)
      .all(wsId);
    res.json({ cards });
  });

  app.post('/api/v1/workspaces/:workspaceId/cards', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { content_id, template_name, aspect_ratio, custom_footer, rendered_image_url } = req.body as {
      content_id?: string;
      template_name?: 'emerald_classic' | 'royal_gold' | 'night_serenity' | 'minimal_parchment';
      aspect_ratio?: '1:1' | '4:5' | '9:16';
      custom_footer?: string;
      rendered_image_url?: string;
    };

    if (!content_id) {
      res.status(400).json({ error: 'يرجى تحديد المحتوى المرتبط بالبطاقة' });
      return;
    }
    const content = db.prepare('SELECT id FROM content_library WHERE id = ? AND workspace_id = ?').get(content_id, wsId);
    if (!content) {
      res.status(404).json({ error: 'المحتوى غير موجود' });
      return;
    }

    const allowedTemplates = new Set(['emerald_classic', 'royal_gold', 'night_serenity', 'minimal_parchment']);
    const allowedRatios = new Set(['1:1', '4:5', '9:16']);
    const tmpl = template_name && allowedTemplates.has(template_name) ? template_name : 'emerald_classic';
    const ratio = aspect_ratio && allowedRatios.has(aspect_ratio) ? aspect_ratio : '1:1';
    const footer = (custom_footer || `صدقة جارية — ${req.workspace!.name}`).trim();
    const imgUrl = (rendered_image_url || '').startsWith('data:image/') ? rendered_image_url! : '';

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO card_designs (id, workspace_id, content_id, template_name, aspect_ratio, custom_footer, rendered_image_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, wsId, content_id, tmpl, ratio, footer, imgUrl, now);

    const card = db.prepare('SELECT * FROM card_designs WHERE id = ?').get(id);
    res.status(201).json({ card });
  });

  // 5. Social Accounts (Encrypted Server-Side Tokens)
  function normalizePageIdServer(raw?: string): string {
    const map: Record<string, string> = {
      '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
      '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
      '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
      '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
    };
    return String(raw || '')
      .replace(/[٠-٩۰-۹]/g, (ch) => map[ch] || ch)
      .replace(/\s+/g, '')
      .trim();
  }

  function listWorkspaceSocialAccounts(req: AuthenticatedRequest, res: express.Response) {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);
    const rows = db
      .prepare(
        `SELECT id, workspace_id, platform, page_id, page_name, encrypted_access_token, token_expires_at, connection_status, created_at
         FROM social_accounts
         WHERE workspace_id = ?
         ORDER BY (connection_status = 'connected') DESC, created_at DESC`
      )
      .all(wsId) as Array<{
      id: string;
      workspace_id: string;
      platform: string;
      page_id: string;
      page_name: string;
      encrypted_access_token: string;
      token_expires_at: string | null;
      connection_status: string;
      created_at: string;
    }>;

    const accounts = rows.map((row) => {
      let hint = 'EAA••••';
      let isSimulation = false;
      try {
        const plain = decryptToken(row.encrypted_access_token);
        if (plain === 'PENDING_REAL_PAGE_TOKEN') {
          hint = 'بانتظار إدخال الرمز الممدد';
        } else {
          hint = maskTokenHint(plain);
          isSimulation = plain.startsWith('MOCK_') || plain.startsWith('TEST_') || plain.startsWith('DEMO_');
        }
      } catch {
        hint = 'EAA••••';
      }
      return {
        id: row.id,
        workspace_id: row.workspace_id,
        platform: row.platform,
        page_id: row.page_id,
        page_name: row.page_name || REAL_PILOT_PAGE_NAME,
        token_hint: hint,
        is_simulation: isSimulation,
        token_expires_at: row.token_expires_at,
        connection_status: row.connection_status,
        created_at: row.created_at
      };
    });

    res.json({ accounts });
  }

  function upsertWorkspaceSocialAccount(req: AuthenticatedRequest, res: express.Response) {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);
    const { account_id, platform, page_id, page_name, access_token } = req.body as {
      account_id?: string;
      platform?: 'facebook' | 'instagram';
      page_id?: string;
      page_name?: string;
      access_token?: string;
    };

    const cleanPlatform = platform === 'instagram' ? 'instagram' : 'facebook';
    const cleanPageId = normalizePageIdServer(page_id);
    const cleanPageName = (page_name || '').trim() || REAL_PILOT_PAGE_NAME;
    const cleanToken = (access_token || '').replace(/\s+/g, '').trim();

    if (!/^\d{5,32}$/.test(cleanPageId)) {
      res.status(422).json({
        error: 'معرّف الصفحة الرقمي (Page ID) يجب أن يتكون من أرقام صحيحة فقط (مثال: 1451526404715614)'
      });
      return;
    }
    if (cleanToken.length < 8) {
      res.status(422).json({
        error: 'يرجى إدخال رمز الوصول الممدد (Extended Page Access Token) الصحيح وغير الفارغ'
      });
      return;
    }

    const isSimulation = cleanToken.startsWith('MOCK_') || cleanToken.startsWith('TEST_') || cleanToken.startsWith('DEMO_');
    const encrypted = encryptToken(cleanToken);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

    let existing = account_id
      ? (db
          .prepare('SELECT id, created_at FROM social_accounts WHERE id = ? AND workspace_id = ?')
          .get(account_id, wsId) as { id: string; created_at: string } | undefined)
      : undefined;

    if (!existing) {
      existing = db
        .prepare('SELECT id, created_at FROM social_accounts WHERE workspace_id = ? AND platform = ? AND page_id = ?')
        .get(wsId, cleanPlatform, cleanPageId) as { id: string; created_at: string } | undefined;
    }

    if (existing) {
      const duplicate = db
        .prepare('SELECT id, created_at FROM social_accounts WHERE workspace_id = ? AND platform = ? AND page_id = ? AND id != ?')
        .get(wsId, cleanPlatform, cleanPageId, existing.id) as { id: string; created_at: string } | undefined;
      if (duplicate) existing = duplicate;

      db.prepare(`
        UPDATE social_accounts
        SET platform = ?, page_id = ?, page_name = ?, encrypted_access_token = ?, token_expires_at = ?, connection_status = 'connected'
        WHERE id = ?
      `).run(cleanPlatform, cleanPageId, cleanPageName, encrypted, expiresAt, existing.id);

      res.json({
        saved: true,
        message: 'تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية',
        account: {
          id: existing.id,
          workspace_id: wsId,
          platform: cleanPlatform,
          page_id: cleanPageId,
          page_name: cleanPageName,
          token_hint: maskTokenHint(cleanToken),
          is_simulation: isSimulation,
          token_expires_at: expiresAt,
          connection_status: 'connected',
          created_at: existing.created_at || now
        }
      });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO social_accounts (id, workspace_id, platform, page_id, page_name, encrypted_access_token, token_expires_at, connection_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'connected', ?)
    `).run(id, wsId, cleanPlatform, cleanPageId, cleanPageName, encrypted, expiresAt, now);

    res.status(201).json({
      saved: true,
      message: 'تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية',
      account: {
        id,
        workspace_id: wsId,
        platform: cleanPlatform,
        page_id: cleanPageId,
        page_name: cleanPageName,
        token_hint: maskTokenHint(cleanToken),
        is_simulation: isSimulation,
        token_expires_at: expiresAt,
        connection_status: 'connected',
        created_at: now
      }
    });
  }

  app.get('/api/v1/workspaces/:workspaceId/social-accounts', requireAuth, requireWorkspaceOwner, listWorkspaceSocialAccounts);
  app.get('/api/v1/workspaces/:workspaceId/accounts', requireAuth, requireWorkspaceOwner, listWorkspaceSocialAccounts);
  app.post('/api/v1/workspaces/:workspaceId/social-accounts', requireAuth, requireWorkspaceOwner, upsertWorkspaceSocialAccount);
  app.post('/api/v1/workspaces/:workspaceId/accounts', requireAuth, requireWorkspaceOwner, upsertWorkspaceSocialAccount);
  app.put('/api/v1/workspaces/:workspaceId/social-accounts', requireAuth, requireWorkspaceOwner, upsertWorkspaceSocialAccount);
  app.put('/api/v1/workspaces/:workspaceId/accounts', requireAuth, requireWorkspaceOwner, upsertWorkspaceSocialAccount);

  app.post('/api/v1/workspaces/:workspaceId/social-accounts/test-post', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { account_id, page_id, access_token, message } = req.body as {
      account_id?: string;
      page_id?: string;
      access_token?: string;
      message?: string;
    };

    let targetPageId = (page_id || '').trim();
    let plainToken = (access_token || '').trim();
    let accountRow: { id: string; page_id: string; encrypted_access_token: string } | undefined;

    if (account_id) {
      accountRow = db
        .prepare('SELECT id, page_id, encrypted_access_token FROM social_accounts WHERE id = ? AND workspace_id = ?')
        .get(account_id, wsId) as { id: string; page_id: string; encrypted_access_token: string } | undefined;
      if (!accountRow) {
        res.status(404).json({ ok: false, status_code: 404, error: 'الصفحة المحددة غير موجودة' });
        return;
      }
      if (!targetPageId) targetPageId = accountRow.page_id;
      if (!plainToken) {
        try {
          plainToken = decryptToken(accountRow.encrypted_access_token);
        } catch {
          res.status(500).json({ ok: false, status_code: 500, error: 'فشل فك تشفير رمز الوصول المحفوظ' });
          return;
        }
      }
    }

    if (!targetPageId || !plainToken) {
      res.status(400).json({ ok: false, status_code: 400, error: 'يرجى تحديد معرّف الصفحة ورمز الوصول أولاً' });
      return;
    }

    const cleanMessage = (message || '').trim() || 'أثر طيب - لا ينقطع: رسالة اختبار النشر الآلي عبر منصة أثر';

    if (plainToken.startsWith('MOCK_') || plainToken.startsWith('TEST_') || plainToken.startsWith('DEMO_')) {
      res.json({
        ok: true,
        mode: 'simulation',
        status_code: 200,
        post_id: `${targetPageId}_${Date.now().toString().slice(-8)}`,
        message: 'تم تنفيذ المنشور التجريبي بنجاح في وضع المحاكاة الآمنة'
      });
      return;
    }

    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    try {
      const params = new URLSearchParams({
        message: cleanMessage,
        access_token: plainToken
      });
      const resp = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(targetPageId)}/feed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      });
      const data = (await resp.json()) as { id?: string; error?: { message?: string } };
      if (!resp.ok || data.error) {
        if (accountRow) {
          db.prepare(`UPDATE social_accounts SET connection_status = 'expired' WHERE id = ?`).run(accountRow.id);
        }
        res.status(resp.status >= 400 ? resp.status : 400).json({
          ok: false,
          mode: 'live_meta',
          status_code: resp.status,
          post_id: '',
          message: data.error?.message || `فشل النشر المباشر (HTTP ${resp.status})`
        });
        return;
      }

      if (accountRow) {
        db.prepare(`UPDATE social_accounts SET connection_status = 'connected' WHERE id = ?`).run(accountRow.id);
        db.prepare(`
          INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
          VALUES (?, ?, NULL, ?, ?, 'success', '', ?)
        `).run(crypto.randomUUID(), wsId, accountRow.id, data.id || '', new Date().toISOString());
      }

      res.json({
        ok: true,
        mode: 'live_meta',
        status_code: resp.status,
        post_id: data.id || '',
        message: 'تم نشر المنشور التجريبي بنجاح مباشرة على صفحة فيسبوك'
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        mode: 'live_meta',
        status_code: 502,
        post_id: '',
        message: err instanceof Error ? err.message : 'تعذر الوصول إلى خوادم Meta Graph API'
      });
    }
  });

  app.post('/api/v1/workspaces/:workspaceId/social-accounts/:accountId/test', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { accountId } = req.params;
    const row = db
      .prepare('SELECT * FROM social_accounts WHERE id = ? AND workspace_id = ?')
      .get(accountId, wsId) as { id: string; page_id: string; encrypted_access_token: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'الحساب غير موجود' });
      return;
    }

    let plainToken = '';
    try {
      plainToken = decryptToken(row.encrypted_access_token);
    } catch {
      res.status(500).json({ ok: false, error: 'فشل فك تشفير الرمز' });
      return;
    }

    if (plainToken.startsWith('MOCK_') || plainToken.startsWith('TEST_') || plainToken.startsWith('DEMO_')) {
      db.prepare(`UPDATE social_accounts SET connection_status = 'connected' WHERE id = ?`).run(row.id);
      res.json({ ok: true, mode: 'simulation', message: 'الاتصال ناجح في وضع المحاكاة الآمنة (التوكن مشفر على الخادم)' });
      return;
    }

    const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
    try {
      const resp = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(row.page_id)}?fields=id,name&access_token=${encodeURIComponent(plainToken)}`
      );
      const data = (await resp.json()) as { id?: string; name?: string; error?: { message?: string } };
      if (!resp.ok || data.error) {
        db.prepare(`UPDATE social_accounts SET connection_status = 'expired' WHERE id = ?`).run(row.id);
        res.status(400).json({ ok: false, error: data.error?.message || 'فشل التحقق من Meta Graph API' });
        return;
      }
      db.prepare(`UPDATE social_accounts SET connection_status = 'connected' WHERE id = ?`).run(row.id);
      res.json({ ok: true, mode: 'live_meta', page_name: data.name, message: `تم التحقق بنجاح من الصفحة: ${data.name || row.page_id}` });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر الوصول إلى خوادم Meta' });
    }
  });

  app.delete('/api/v1/workspaces/:workspaceId/social-accounts/:accountId', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { accountId } = req.params;
    const result = db.prepare('DELETE FROM social_accounts WHERE id = ? AND workspace_id = ?').run(accountId, wsId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'الحساب غير موجود' });
      return;
    }
    res.json({ deleted: true });
  });

  // 6. Publish Schedule & Immediate Execution
  app.get('/api/v1/workspaces/:workspaceId/schedules', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);
    const schedules = db
      .prepare(`
        SELECT ps.*,
               COALESCE(cl.title, 'اختيار ذكي تلقائي (من الموثق)') AS content_title,
               cl.category AS content_category,
               cl.verification_status AS content_verification_status,
               COALESCE(sa.page_name, ?) AS page_name,
               COALESCE(sa.page_id, '') AS page_id,
               COALESCE(sa.platform, 'facebook') AS platform,
               cd.template_name AS card_template
        FROM publish_schedule ps
        LEFT JOIN content_library cl ON cl.id = ps.content_id
        LEFT JOIN social_accounts sa ON sa.id = ps.social_account_id
        LEFT JOIN card_designs cd ON cd.id = ps.card_design_id
        WHERE ps.workspace_id = ?
        ORDER BY ps.scheduled_for DESC
        LIMIT 100
      `)
      .all(REAL_PILOT_PAGE_NAME, wsId);
    res.json({ schedules });
  });

  app.post('/api/v1/workspaces/:workspaceId/schedules', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);
    const { content_id, social_account_id, card_design_id, scheduled_for, recurrence_rule, publish_now } = req.body as {
      content_id?: string | null;
      social_account_id?: string;
      card_design_id?: string | null;
      scheduled_for?: string;
      recurrence_rule?: 'once' | 'daily' | 'weekly' | 'fajr_adhkar' | 'morning_adhkar' | 'evening_adhkar' | 'friday_special';
      publish_now?: boolean;
    };

    if (!social_account_id) {
      res.status(400).json({ error: 'يرجى تحديد الصفحة المستهدفة للنشر' });
      return;
    }

    const social = db.prepare('SELECT id FROM social_accounts WHERE id = ? AND workspace_id = ?').get(social_account_id, wsId);
    if (!social) {
      res.status(404).json({ error: 'الصفحة المستهدفة غير موجودة في هذه المساحة' });
      return;
    }

    if (content_id) {
      const content = db
        .prepare('SELECT id, verification_status FROM content_library WHERE id = ? AND workspace_id = ?')
        .get(content_id, wsId) as { id: string; verification_status: string } | undefined;
      if (!content) {
        res.status(404).json({ error: 'المحتوى المحدد غير موجود' });
        return;
      }
      if (content.verification_status !== 'verified') {
        res.status(422).json({
          error: 'لا يمكن جدولة محتوى غير موثق. يجب اعتماد النص في المدقق الشرعي (ATHAR VERIFY) أولاً.'
        });
        return;
      }
    } else {
      const verifiedCount = (
        db.prepare(`SELECT COUNT(*) AS cnt FROM content_library WHERE workspace_id = ? AND verification_status = 'verified'`).get(wsId) as {
          cnt: number;
        }
      ).cnt;
      if (verifiedCount === 0) {
        res.status(422).json({
          error: 'لا يوجد محتوى معتمد (موثق) في المكتبة حالياً. يرجى اعتماد نص واحد على الأقل أولاً.'
        });
        return;
      }
    }

    const allowedRules = new Set(['once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special']);
    const rule = recurrence_rule && allowedRules.has(recurrence_rule) ? recurrence_rule : 'once';
    const schedIso = publish_now
      ? new Date().toISOString()
      : scheduled_for && !Number.isNaN(new Date(scheduled_for).getTime())
        ? new Date(scheduled_for).toISOString()
        : new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO publish_schedule (id, workspace_id, content_id, social_account_id, card_design_id, scheduled_for, recurrence_rule, status, retry_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)
    `).run(id, wsId, content_id || null, social_account_id, card_design_id || null, schedIso, rule, now);

    const fetchSerialized = (schedId: string) =>
      db
        .prepare(`
          SELECT ps.*,
                 COALESCE(cl.title, 'اختيار ذكي تلقائي (من الموثق)') AS content_title,
                 cl.category AS content_category,
                 cl.verification_status AS content_verification_status,
                 COALESCE(sa.page_name, ?) AS page_name,
                 COALESCE(sa.page_id, '') AS page_id,
                 COALESCE(sa.platform, 'facebook') AS platform
          FROM publish_schedule ps
          LEFT JOIN content_library cl ON cl.id = ps.content_id
          LEFT JOIN social_accounts sa ON sa.id = ps.social_account_id
          WHERE ps.id = ?
        `)
        .get(REAL_PILOT_PAGE_NAME, schedId);

    if (publish_now) {
      const execResult = await executeScheduleItem(id, true);
      res.status(201).json({ schedule: fetchSerialized(id), execution: execResult });
      return;
    }

    res.status(201).json({ schedule: fetchSerialized(id) });
  });

  app.patch('/api/v1/workspaces/:workspaceId/schedules/:scheduleId', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { scheduleId } = req.params;
    const existing = db.prepare('SELECT * FROM publish_schedule WHERE id = ? AND workspace_id = ?').get(scheduleId, wsId) as
      | { id: string; content_id: string | null; social_account_id: string; scheduled_for: string; recurrence_rule: string; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'مهمة الجدولة غير موجودة' });
      return;
    }

    const { content_id, social_account_id, scheduled_for, recurrence_rule, status } = req.body as {
      content_id?: string | null;
      social_account_id?: string;
      scheduled_for?: string;
      recurrence_rule?: string;
      status?: string;
    };

    let nextSocialId = existing.social_account_id;
    if (social_account_id) {
      const social = db.prepare('SELECT id FROM social_accounts WHERE id = ? AND workspace_id = ?').get(social_account_id, wsId);
      if (!social) {
        res.status(404).json({ error: 'الصفحة المستهدفة غير موجودة' });
        return;
      }
      nextSocialId = social_account_id;
    }

    let nextContentId = existing.content_id;
    if (content_id !== undefined) {
      if (content_id) {
        const content = db.prepare('SELECT id, verification_status FROM content_library WHERE id = ? AND workspace_id = ?').get(content_id, wsId) as
          | { id: string; verification_status: string }
          | undefined;
        if (!content || content.verification_status !== 'verified') {
          res.status(422).json({ error: 'لا يمكن جدولة محتوى غير موثق شرعياً' });
          return;
        }
        nextContentId = content.id;
      } else {
        nextContentId = null;
      }
    }

    const allowedRules = new Set(['once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special']);
    const nextRule = recurrence_rule && allowedRules.has(recurrence_rule) ? recurrence_rule : existing.recurrence_rule;
    const nextSched =
      scheduled_for && !Number.isNaN(new Date(scheduled_for).getTime())
        ? new Date(scheduled_for).toISOString()
        : existing.scheduled_for;
    const nextStatus = status === 'pending' || status === 'cancelled' ? status : existing.status;

    db.prepare(`
      UPDATE publish_schedule
      SET content_id = ?, social_account_id = ?, scheduled_for = ?, recurrence_rule = ?, status = ?
      WHERE id = ? AND workspace_id = ?
    `).run(nextContentId, nextSocialId, nextSched, nextRule, nextStatus, scheduleId, wsId);

    const updated = db
      .prepare(`
        SELECT ps.*,
               COALESCE(cl.title, 'اختيار ذكي تلقائي (من الموثق)') AS content_title,
               COALESCE(sa.page_name, ?) AS page_name,
               COALESCE(sa.page_id, '') AS page_id
        FROM publish_schedule ps
        LEFT JOIN content_library cl ON cl.id = ps.content_id
        LEFT JOIN social_accounts sa ON sa.id = ps.social_account_id
        WHERE ps.id = ?
      `)
      .get(REAL_PILOT_PAGE_NAME, scheduleId);
    res.json({ schedule: updated });
  });

  app.post('/api/v1/workspaces/:workspaceId/schedules/process-due', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    migrateLegacyPageBindings(wsId);
    if (req.workspace!.engine_status !== 'running') {
      db.prepare(`UPDATE workspaces SET engine_status = 'running' WHERE id = ?`).run(wsId);
    }
    const summary = await runDueSchedulesTick(wsId);
    res.json({
      ...summary,
      message:
        summary.processed > 0
          ? `تم فحص المستحقات: معالجة ${summary.processed} مهمة (نُشرت: ${summary.published}، فشلت: ${summary.failed})`
          : 'لا توجد مهام مستحقة للتنفيذ في الوقت الحالي'
    });
  });

  app.post('/api/v1/workspaces/:workspaceId/schedules/:scheduleId/publish-now', requireAuth, requireWorkspaceOwner, async (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { scheduleId } = req.params;
    const row = db.prepare('SELECT id FROM publish_schedule WHERE id = ? AND workspace_id = ?').get(scheduleId, wsId);
    if (!row) {
      res.status(404).json({ error: 'مهمة الجدولة غير موجودة' });
      return;
    }
    const result = await executeScheduleItem(scheduleId, true);
    res.status(result.success ? 200 : 400).json(result);
  });

  app.delete('/api/v1/workspaces/:workspaceId/schedules/:scheduleId', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const { scheduleId } = req.params;
    const result = db.prepare('DELETE FROM publish_schedule WHERE id = ? AND workspace_id = ?').run(scheduleId, wsId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'مهمة الجدولة غير موجودة' });
      return;
    }
    res.json({ deleted: true });
  });

  // 7. Analytics & CSV Export
  app.get('/api/v1/workspaces/:workspaceId/analytics', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const logs = db
      .prepare(`
        SELECT pl.*, sa.page_name, sa.platform, ps.recurrence_rule, cl.title AS content_title, cl.category AS content_category
        FROM publish_logs pl
        LEFT JOIN social_accounts sa ON sa.id = pl.social_account_id
        LEFT JOIN publish_schedule ps ON ps.id = pl.schedule_id
        LEFT JOIN content_library cl ON cl.id = ps.content_id
        WHERE pl.workspace_id = ?
        ORDER BY pl.published_at DESC
        LIMIT 100
      `)
      .all(wsId);

    const byCategory = db
      .prepare(`
        SELECT category, COUNT(*) AS total, SUM(publish_count) AS total_publishes
        FROM content_library
        WHERE workspace_id = ?
        GROUP BY category
      `)
      .all(wsId);

    const byVerification = db
      .prepare(`
        SELECT verification_status, COUNT(*) AS count
        FROM content_library
        WHERE workspace_id = ?
        GROUP BY verification_status
      `)
      .all(wsId);

    res.json({ logs, by_category: byCategory, by_verification: byVerification });
  });

  app.get('/api/v1/workspaces/:workspaceId/analytics/export.csv', requireAuth, requireWorkspaceOwner, (req: AuthenticatedRequest, res) => {
    const wsId = req.workspace!.id;
    const logs = db
      .prepare(`
        SELECT pl.published_at, pl.status, pl.platform_post_id, pl.error_message, sa.platform, sa.page_name, cl.title AS content_title
        FROM publish_logs pl
        LEFT JOIN social_accounts sa ON sa.id = pl.social_account_id
        LEFT JOIN publish_schedule ps ON ps.id = pl.schedule_id
        LEFT JOIN content_library cl ON cl.id = ps.content_id
        WHERE pl.workspace_id = ?
        ORDER BY pl.published_at DESC
      `)
      .all(wsId) as Array<Record<string, unknown>>;

    const headers = ['تاريخ النشر', 'الحالة', 'المنصة', 'اسم الصفحة', 'عنوان المحتوى', 'معرف المنشور', 'رسالة الخطأ'];
    const rows = logs.map((r) =>
      [
        escapeCsvField(r.published_at),
        escapeCsvField(r.status),
        escapeCsvField(r.platform),
        escapeCsvField(r.page_name),
        escapeCsvField(r.content_title),
        escapeCsvField(r.platform_post_id),
        escapeCsvField(r.error_message)
      ].join(',')
    );

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="athar-publish-report.csv"');
    res.send(csvContent);
  });

  // Vite / Static Frontend Serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Background ATHAR ENGINE Scheduler Loop (every 30s)
  setInterval(() => {
    runDueSchedulesTick().catch((err) => {
      console.error('[ATHAR ENGINE] Scheduler tick error:', err);
    });
  }, 30_000);

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ATHAR AI | أثر server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ATHAR AI server:', err);
  process.exit(1);
});
