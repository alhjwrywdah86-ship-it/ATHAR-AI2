import crypto from 'node:crypto';
import { db } from './db.ts';
import { decryptToken } from './security.ts';

interface ScheduleRow {
  id: string;
  workspace_id: string;
  content_id: string | null;
  social_account_id: string;
  card_design_id: string | null;
  scheduled_for: string;
  recurrence_rule: string;
  status: string;
  retry_count: number;
}

interface ContentRow {
  id: string;
  title: string;
  body_text: string;
  source_reference: string;
  hadith_grade: string;
  category: string;
  verification_status: string;
}

interface SocialRow {
  id: string;
  platform: string;
  page_id: string;
  page_name: string;
  encrypted_access_token: string;
  connection_status: string;
}

interface WorkspaceRow {
  id: string;
  name: string;
  dedication_note: string;
  timezone: string;
  engine_status: string;
  daily_post_limit: number;
}

export function getWorkspaceTodayStartIso(tzName: string): string {
  const tz = (tzName || 'Asia/Aden').trim() || 'Asia/Aden';
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      // Asia/Aden is UTC+03:00 year-round (no DST)
      if (tz === 'Asia/Aden') {
        return new Date(`${year}-${month}-${day}T00:00:00+03:00`).toISOString();
      }
      const d = new Date(`${year}-${month}-${day}T00:00:00Z`);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
  } catch {
    // fallback below
  }
  const fallback = new Date();
  fallback.setUTCHours(0, 0, 0, 0);
  return fallback.toISOString();
}

function computeNextRunIso(currentIso: string, rule: string): string | null {
  const base = new Date(currentIso);
  if (Number.isNaN(base.getTime())) return null;
  const now = Date.now();

  switch (rule) {
    case 'daily':
    case 'fajr_adhkar':
    case 'morning_adhkar':
    case 'evening_adhkar': {
      do {
        base.setUTCDate(base.getUTCDate() + 1);
      } while (base.getTime() <= now);
      return base.toISOString();
    }
    case 'weekly':
    case 'friday_special': {
      do {
        base.setUTCDate(base.getUTCDate() + 7);
      } while (base.getTime() <= now);
      return base.toISOString();
    }
    default:
      return null;
  }
}

function formatPostMessage(content: ContentRow, dedicationNote: string): string {
  const parts = [content.body_text.trim()];
  if (content.source_reference) {
    parts.push(`— ${content.source_reference}${content.hadith_grade ? ` (${content.hadith_grade})` : ''}`);
  }
  if (dedicationNote) {
    parts.push(`\n${dedicationNote}`);
  }
  return parts.join('\n');
}

async function dispatchToMetaGraphApi(
  social: SocialRow,
  message: string,
  renderedImageUrl?: string
): Promise<{ ok: boolean; postId?: string; error?: string }> {
  let plainToken = '';
  try {
    plainToken = decryptToken(social.encrypted_access_token);
  } catch {
    return { ok: false, error: 'تعذر فك تشفير رمز الوصول الخاص بالصفحة' };
  }

  if (!plainToken || plainToken === 'PENDING_REAL_PAGE_TOKEN') {
    return { ok: false, error: 'لم يتم حفظ رمز وصول حقيقي للصفحة بعد. يرجى ربط الصفحة برمز EAA الممدد.' };
  }

  if (plainToken.startsWith('MOCK_') || plainToken.startsWith('TEST_') || plainToken.startsWith('DEMO_')) {
    return {
      ok: true,
      postId: `${social.page_id}_${Date.now().toString().slice(-8)}`
    };
  }

  const version = process.env.META_GRAPH_API_VERSION || 'v21.0';
  try {
    if (renderedImageUrl && renderedImageUrl.startsWith('data:image/')) {
      const base64Data = renderedImageUrl.split(',')[1];
      const binary = Buffer.from(base64Data, 'base64');
      const form = new FormData();
      form.append('caption', message);
      form.append('access_token', plainToken);
      form.append('source', new Blob([binary], { type: 'image/png' }), 'athar-card.png');

      const resp = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(social.page_id)}/photos`, {
        method: 'POST',
        body: form
      });
      const json = (await resp.json()) as { id?: string; post_id?: string; error?: { message?: string } };
      if (!resp.ok || json.error) {
        return { ok: false, error: json.error?.message || `Meta Graph API HTTP ${resp.status}` };
      }
      return { ok: true, postId: json.post_id || json.id || '' };
    }

    const params = new URLSearchParams({
      message,
      access_token: plainToken
    });
    const resp = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(social.page_id)}/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    const json = (await resp.json()) as { id?: string; error?: { message?: string } };
    if (!resp.ok || json.error) {
      return { ok: false, error: json.error?.message || `Meta Graph API HTTP ${resp.status}` };
    }
    return { ok: true, postId: json.id || '' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل الاتصال بواجهة Meta Graph API'
    };
  }
}

export async function executeScheduleItem(scheduleId: string, bypassTimeCheck = false): Promise<{ success: boolean; message: string; postId?: string }> {
  const schedule = db.prepare('SELECT * FROM publish_schedule WHERE id = ?').get(scheduleId) as ScheduleRow | undefined;
  if (!schedule) {
    return { success: false, message: 'مهمة الجدولة غير موجودة' };
  }

  const workspace = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(schedule.workspace_id) as WorkspaceRow | undefined;
  if (!workspace) {
    return { success: false, message: 'مساحة العمل غير موجودة' };
  }

  if (!bypassTimeCheck && workspace.engine_status !== 'running') {
    return { success: false, message: 'محرك النشر متوقف أو في حالة إيقاف مؤقت' };
  }

  const todayStartIso = getWorkspaceTodayStartIso(workspace.timezone);
  const todayCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM publish_logs WHERE workspace_id = ? AND status = 'success' AND published_at >= ?`)
    .get(workspace.id, todayStartIso) as { cnt: number };

  if (todayCountRow.cnt >= workspace.daily_post_limit) {
    return { success: false, message: `تم بلوغ الحد اليومي للنشر (${workspace.daily_post_limit} منشورات)` };
  }

  const social = db.prepare('SELECT * FROM social_accounts WHERE id = ? AND workspace_id = ?').get(schedule.social_account_id, workspace.id) as SocialRow | undefined;
  if (!social || social.connection_status !== 'connected') {
    const now = new Date().toISOString();
    db.prepare(`UPDATE publish_schedule SET status = 'failed', retry_count = retry_count + 1 WHERE id = ?`).run(schedule.id);
    db.prepare(`
      INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
      VALUES (?, ?, ?, ?, '', 'failed', ?, ?)
    `).run(
      crypto.randomUUID(),
      workspace.id,
      schedule.id,
      social?.id || schedule.social_account_id,
      'الصفحة غير متصلة بعد أو لم يُحفظ رمز الوصول الممدد الحقيقي',
      now
    );
    return { success: false, message: 'الحساب الاجتماعي غير متصل أو لم يُحفظ رمز الوصول الحقيقي' };
  }

  // Pick content strictly from verified items
  let content: ContentRow | undefined;
  if (schedule.content_id) {
    content = db.prepare('SELECT * FROM content_library WHERE id = ? AND workspace_id = ?').get(schedule.content_id, workspace.id) as ContentRow | undefined;
  } else {
    content = db.prepare(`
      SELECT * FROM content_library
      WHERE workspace_id = ? AND verification_status = 'verified'
      ORDER BY publish_count ASC, COALESCE(last_published_at, '') ASC
      LIMIT 1
    `).get(workspace.id) as ContentRow | undefined;
  }

  if (!content) {
    return { success: false, message: 'لا يوجد محتوى موثق (verified) متاح للنشر في المكتبة' };
  }

  if (content.verification_status !== 'verified') {
    const now = new Date().toISOString();
    db.prepare(`UPDATE publish_schedule SET status = 'failed' WHERE id = ?`).run(schedule.id);
    db.prepare(`
      INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
      VALUES (?, ?, ?, ?, '', 'failed', ?, ?)
    `).run(
      crypto.randomUUID(),
      workspace.id,
      schedule.id,
      social.id,
      'ممنوع النشر: المحتوى لم يجتز مرحلة التدقيق الشرعي (ATHAR VERIFY)',
      now
    );
    return { success: false, message: 'ممنوع النشر: المحتوى غير موثق شرعياً' };
  }

  let cardImageUrl: string | undefined;
  if (schedule.card_design_id) {
    const card = db.prepare('SELECT rendered_image_url FROM card_designs WHERE id = ? AND workspace_id = ?').get(schedule.card_design_id, workspace.id) as { rendered_image_url: string } | undefined;
    if (card?.rendered_image_url) {
      cardImageUrl = card.rendered_image_url;
    }
  }

  db.prepare(`UPDATE publish_schedule SET status = 'processing' WHERE id = ?`).run(schedule.id);
  const message = formatPostMessage(content, workspace.dedication_note || '');
  const result = await dispatchToMetaGraphApi(social, message, cardImageUrl);
  const now = new Date().toISOString();

  if (result.ok) {
    db.prepare(`UPDATE publish_schedule SET status = 'published' WHERE id = ?`).run(schedule.id);
    db.prepare(`UPDATE content_library SET publish_count = publish_count + 1, last_published_at = ? WHERE id = ?`).run(now, content.id);
    db.prepare(`
      INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
      VALUES (?, ?, ?, ?, ?, 'success', '', ?)
    `).run(crypto.randomUUID(), workspace.id, schedule.id, social.id, result.postId || '', now);

    const nextIso = computeNextRunIso(schedule.scheduled_for, schedule.recurrence_rule);
    if (nextIso) {
      db.prepare(`
        INSERT INTO publish_schedule (id, workspace_id, content_id, social_account_id, card_design_id, scheduled_for, recurrence_rule, status, retry_count, created_at)
        VALUES (?, ?, NULL, ?, NULL, ?, ?, 'pending', 0, ?)
      `).run(crypto.randomUUID(), workspace.id, social.id, nextIso, schedule.recurrence_rule, now);
    }

    return { success: true, message: 'تم النشر بنجاح وتوثيق العملية في السجل', postId: result.postId };
  }

  const nextRetries = schedule.retry_count + 1;
  db.prepare(`UPDATE publish_schedule SET status = 'failed', retry_count = ? WHERE id = ?`).run(nextRetries, schedule.id);
  db.prepare(`
    INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
    VALUES (?, ?, ?, ?, '', 'failed', ?, ?)
  `).run(crypto.randomUUID(), workspace.id, schedule.id, social.id, result.error || 'خطأ غير متوقع أثناء النشر', now);

  return { success: false, message: result.error || 'فشلت عملية النشر' };
}

export async function runDueSchedulesTick(workspaceId?: string): Promise<{ processed: number; published: number; failed: number }> {
  const now = new Date().toISOString();
  const due = (
    workspaceId
      ? db.prepare(`
          SELECT ps.id
          FROM publish_schedule ps
          JOIN workspaces w ON w.id = ps.workspace_id
          WHERE ps.workspace_id = ? AND ps.status = 'pending' AND ps.scheduled_for <= ? AND w.engine_status = 'running'
          ORDER BY ps.scheduled_for ASC
          LIMIT 10
        `).all(workspaceId, now)
      : db.prepare(`
          SELECT ps.id
          FROM publish_schedule ps
          JOIN workspaces w ON w.id = ps.workspace_id
          WHERE ps.status = 'pending' AND ps.scheduled_for <= ? AND w.engine_status = 'running'
          ORDER BY ps.scheduled_for ASC
          LIMIT 10
        `).all(now)
  ) as Array<{ id: string }>;

  let published = 0;
  let failed = 0;
  for (const row of due) {
    const res = await executeScheduleItem(row.id, false);
    if (res.success) published += 1;
    else failed += 1;
  }
  return { processed: due.length, published, failed };
}
