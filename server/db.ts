import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { AUTHENTIC_SEED_CONTENT } from './seedData.ts';
import { encryptToken } from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'athar.db');
export const db = new DatabaseSync(DB_PATH);

export const REAL_PILOT_PAGE_ID = '1451526404715614';
export const REAL_PILOT_PAGE_NAME = 'أثر طيب - لا ينقطع';
export const LEGACY_DEMO_PAGE_ID = '104829103847100';

export function initDatabase(): void {
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL DEFAULT 'مساحة الصدقة الجارية',
      deceased_name TEXT NOT NULL DEFAULT '',
      dedication_note TEXT DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      timezone TEXT NOT NULL DEFAULT 'Asia/Aden',
      engine_status TEXT NOT NULL DEFAULT 'running' CHECK (engine_status IN ('running', 'paused', 'stopped')),
      daily_post_limit INTEGER NOT NULL DEFAULT 6,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS social_accounts (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      platform TEXT NOT NULL CHECK (platform IN ('facebook', 'instagram')),
      page_id TEXT NOT NULL,
      page_name TEXT NOT NULL,
      encrypted_access_token TEXT NOT NULL,
      token_expires_at TEXT,
      connection_status TEXT NOT NULL DEFAULT 'connected' CHECK (connection_status IN ('connected', 'expired', 'disconnected')),
      created_at TEXT NOT NULL,
      UNIQUE (workspace_id, platform, page_id)
    );

    CREATE TABLE IF NOT EXISTS content_library (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK (category IN ('quran', 'hadith', 'athkar_dua', 'sermon_quote', 'general')),
      title TEXT NOT NULL,
      body_text TEXT NOT NULL,
      source_reference TEXT NOT NULL DEFAULT '',
      hadith_grade TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '',
      verification_status TEXT NOT NULL DEFAULT 'needs_review' CHECK (verification_status IN ('verified', 'needs_review', 'rejected')),
      publish_count INTEGER NOT NULL DEFAULT 0,
      last_published_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS verification_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      content_id TEXT NOT NULL REFERENCES content_library(id) ON DELETE CASCADE,
      checked_by TEXT NOT NULL CHECK (checked_by IN ('athar_verify_ai', 'human_reviewer')),
      status TEXT NOT NULL CHECK (status IN ('verified', 'needs_review', 'rejected')),
      reasons TEXT NOT NULL DEFAULT '[]',
      reviewer_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_designs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      content_id TEXT NOT NULL REFERENCES content_library(id) ON DELETE CASCADE,
      template_name TEXT NOT NULL CHECK (template_name IN ('emerald_classic', 'royal_gold', 'night_serenity', 'minimal_parchment')),
      aspect_ratio TEXT NOT NULL CHECK (aspect_ratio IN ('1:1', '4:5', '9:16')),
      custom_footer TEXT NOT NULL DEFAULT '',
      rendered_image_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publish_schedule (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      content_id TEXT REFERENCES content_library(id) ON DELETE SET NULL,
      social_account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
      card_design_id TEXT REFERENCES card_designs(id) ON DELETE SET NULL,
      scheduled_for TEXT NOT NULL,
      recurrence_rule TEXT NOT NULL DEFAULT 'once' CHECK (recurrence_rule IN ('once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publish_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      schedule_id TEXT REFERENCES publish_schedule(id) ON DELETE SET NULL,
      social_account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
      platform_post_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
      error_message TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ws_owner ON workspaces(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_content_ws ON content_library(workspace_id, verification_status);
    CREATE INDEX IF NOT EXISTS idx_sched_ws ON publish_schedule(workspace_id, status, scheduled_for);
    CREATE INDEX IF NOT EXISTS idx_logs_ws ON publish_logs(workspace_id, published_at);
  `);

  // Ensure existing SQLite DBs allow 'morning_adhkar' in publish_schedule
  const tableRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'publish_schedule'`)
    .get() as { sql?: string } | undefined;
  if (tableRow?.sql && !tableRow.sql.includes('morning_adhkar')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE publish_schedule_new (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        content_id TEXT REFERENCES content_library(id) ON DELETE SET NULL,
        social_account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
        card_design_id TEXT REFERENCES card_designs(id) ON DELETE SET NULL,
        scheduled_for TEXT NOT NULL,
        recurrence_rule TEXT NOT NULL DEFAULT 'once' CHECK (recurrence_rule IN ('once', 'daily', 'weekly', 'fajr_adhkar', 'morning_adhkar', 'evening_adhkar', 'friday_special')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
        retry_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      INSERT INTO publish_schedule_new SELECT * FROM publish_schedule;
      DROP TABLE publish_schedule;
      ALTER TABLE publish_schedule_new RENAME TO publish_schedule;
      CREATE INDEX IF NOT EXISTS idx_sched_ws ON publish_schedule(workspace_id, status, scheduled_for);
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const wsCols = (db.prepare(`PRAGMA table_info(workspaces)`).all() as Array<{ name: string }>).map((c) => c.name);
  if (!wsCols.includes('deceased_name')) {
    db.exec(`ALTER TABLE workspaces ADD COLUMN deceased_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!wsCols.includes('contact_email')) {
    db.exec(`ALTER TABLE workspaces ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''`);
  }
}

export function migrateLegacyPageBindings(workspaceId: string): void {
  const legacyAccounts = db
    .prepare('SELECT id FROM social_accounts WHERE workspace_id = ? AND page_id = ?')
    .all(workspaceId, LEGACY_DEMO_PAGE_ID) as Array<{ id: string }>;
  const realAcc = db
    .prepare('SELECT id, page_name FROM social_accounts WHERE workspace_id = ? AND page_id = ?')
    .get(workspaceId, REAL_PILOT_PAGE_ID) as { id: string; page_name: string } | undefined;

  if (realAcc && (!realAcc.page_name || realAcc.page_name.includes('وضع المحاكاة'))) {
    db.prepare('UPDATE social_accounts SET page_name = ? WHERE id = ?').run(REAL_PILOT_PAGE_NAME, realAcc.id);
  }

  if (legacyAccounts.length > 0) {
    if (realAcc) {
      for (const legacy of legacyAccounts) {
        db.prepare('UPDATE publish_schedule SET social_account_id = ? WHERE workspace_id = ? AND social_account_id = ?').run(
          realAcc.id,
          workspaceId,
          legacy.id
        );
        db.prepare('UPDATE publish_logs SET social_account_id = ? WHERE workspace_id = ? AND social_account_id = ?').run(
          realAcc.id,
          workspaceId,
          legacy.id
        );
        db.prepare('DELETE FROM social_accounts WHERE id = ?').run(legacy.id);
      }
    } else {
      const primary = legacyAccounts[0];
      db.prepare(`
        UPDATE social_accounts
        SET page_id = ?, page_name = ?, encrypted_access_token = ?, connection_status = 'disconnected'
        WHERE id = ?
      `).run(REAL_PILOT_PAGE_ID, REAL_PILOT_PAGE_NAME, encryptToken('PENDING_REAL_PAGE_TOKEN'), primary.id);
      for (let i = 1; i < legacyAccounts.length; i++) {
        const extra = legacyAccounts[i];
        db.prepare('UPDATE publish_schedule SET social_account_id = ? WHERE workspace_id = ? AND social_account_id = ?').run(
          primary.id,
          workspaceId,
          extra.id
        );
        db.prepare('UPDATE publish_logs SET social_account_id = ? WHERE workspace_id = ? AND social_account_id = ?').run(
          primary.id,
          workspaceId,
          extra.id
        );
        db.prepare('DELETE FROM social_accounts WHERE id = ?').run(extra.id);
      }
    }
  }
}

export function seedPilotWorkspaceForUser(userId: string, ownerEmail = ''): string {
  const workspaceId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO workspaces (id, owner_user_id, name, deceased_name, dedication_note, contact_email, timezone, engine_status, daily_post_limit, created_at)
    VALUES (?, ?, ?, '', ?, ?, ?, 'running', 6, ?)
  `).run(
    workspaceId,
    userId,
    'أثر طيب | لا ينقطع',
    'صدقة جارية — اللهم اغفر له وارحمه واجعل هذا العمل خالصاً لوجهك الكريم أثراً طيباً لا ينقطع',
    (ownerEmail || '').trim().toLowerCase(),
    'Asia/Aden',
    now
  );

  // Seed the real pilot Facebook Page ID awaiting user's Extended Page Access Token
  const socialId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO social_accounts (id, workspace_id, platform, page_id, page_name, encrypted_access_token, token_expires_at, connection_status, created_at)
    VALUES (?, ?, 'facebook', ?, ?, ?, NULL, 'disconnected', ?)
  `).run(
    socialId,
    workspaceId,
    REAL_PILOT_PAGE_ID,
    REAL_PILOT_PAGE_NAME,
    encryptToken('PENDING_REAL_PAGE_TOKEN'),
    now
  );

  const insertContent = db.prepare(`
    INSERT INTO content_library (id, workspace_id, category, title, body_text, source_reference, hadith_grade, tags, verification_status, publish_count, last_published_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertVerifLog = db.prepare(`
    INSERT INTO verification_logs (id, workspace_id, content_id, checked_by, status, reasons, reviewer_notes, created_at)
    VALUES (?, ?, ?, 'athar_verify_ai', ?, ?, ?, ?)
  `);

  const seededIds: string[] = [];

  AUTHENTIC_SEED_CONTENT.forEach((item, index) => {
    const contentId = crypto.randomUUID();
    seededIds.push(contentId);
    const createdAt = new Date(Date.now() - (AUTHENTIC_SEED_CONTENT.length - index) * 3600000).toISOString();
    const isPublishedSample = index < 2 && item.verification_status === 'verified';
    const lastPub = isPublishedSample ? new Date(Date.now() - (index + 1) * 7200000).toISOString() : null;

    insertContent.run(
      contentId,
      workspaceId,
      item.category,
      item.title,
      item.body_text,
      item.source_reference,
      item.hadith_grade,
      item.tags,
      item.verification_status,
      isPublishedSample ? 1 : 0,
      lastPub,
      createdAt
    );

    insertVerifLog.run(
      crypto.randomUUID(),
      workspaceId,
      contentId,
      item.verification_status,
      JSON.stringify(item.reasons),
      item.reviewer_notes,
      createdAt
    );
  });

  // Seed 2 historical publish logs & 2 upcoming schedules linked to real Page ID 1451526404715614
  const insertSchedule = db.prepare(`
    INSERT INTO publish_schedule (id, workspace_id, content_id, social_account_id, card_design_id, scheduled_for, recurrence_rule, status, retry_count, created_at)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 0, ?)
  `);
  const insertPublishLog = db.prepare(`
    INSERT INTO publish_logs (id, workspace_id, schedule_id, social_account_id, platform_post_id, status, error_message, published_at)
    VALUES (?, ?, ?, ?, ?, 'success', '', ?)
  `);

  const histSchedId1 = crypto.randomUUID();
  const histTime1 = new Date(Date.now() - 14400000).toISOString();
  insertSchedule.run(histSchedId1, workspaceId, seededIds[0], socialId, histTime1, 'daily', 'published', histTime1);
  insertPublishLog.run(crypto.randomUUID(), workspaceId, histSchedId1, socialId, `${REAL_PILOT_PAGE_ID}_seed_01`, histTime1);

  const histSchedId2 = crypto.randomUUID();
  const histTime2 = new Date(Date.now() - 7200000).toISOString();
  insertSchedule.run(histSchedId2, workspaceId, seededIds[5], socialId, histTime2, 'morning_adhkar', 'published', histTime2);
  insertPublishLog.run(crypto.randomUUID(), workspaceId, histSchedId2, socialId, `${REAL_PILOT_PAGE_ID}_seed_02`, histTime2);

  // Upcoming scheduled tasks
  insertSchedule.run(
    crypto.randomUUID(),
    workspaceId,
    seededIds[11],
    socialId,
    new Date(Date.now() + 3 * 3600000).toISOString(),
    'evening_adhkar',
    'pending',
    now
  );
  insertSchedule.run(
    crypto.randomUUID(),
    workspaceId,
    seededIds[12],
    socialId,
    new Date(Date.now() + 12 * 3600000).toISOString(),
    'friday_special',
    'pending',
    now
  );

  return workspaceId;
}
