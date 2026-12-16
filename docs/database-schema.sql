-- ============================================================================
-- ATHAR AI | أثر — Complete PostgreSQL Database Schema
-- Multi-Tenant Faith-Based Automated Publishing SaaS (صدقة جارية)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 2. Workspaces (Strict Multi-Tenant Isolation)
CREATE TABLE IF NOT EXISTS workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(180) NOT NULL DEFAULT 'أثر طيب | لا ينقطع',
    dedication_note TEXT DEFAULT 'صدقة جارية على روح الفقيد — اللهم اغفر له وارحمه واجعل هذا العمل في ميزان حسناته',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Aden',
    engine_status VARCHAR(20) NOT NULL DEFAULT 'running'
        CHECK (engine_status IN ('running', 'paused', 'stopped')),
    daily_post_limit INTEGER NOT NULL DEFAULT 6 CHECK (daily_post_limit BETWEEN 1 AND 50),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);

-- 3. Social Accounts (Encrypted Meta/Facebook & Instagram Tokens)
CREATE TABLE IF NOT EXISTS social_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    platform VARCHAR(32) NOT NULL CHECK (platform IN ('facebook', 'instagram')),
    page_id VARCHAR(128) NOT NULL,
    page_name VARCHAR(200) NOT NULL,
    encrypted_access_token TEXT NOT NULL,
    token_expires_at TIMESTAMPTZ,
    connection_status VARCHAR(24) NOT NULL DEFAULT 'connected'
        CHECK (connection_status IN ('connected', 'expired', 'disconnected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, platform, page_id)
);

CREATE INDEX IF NOT EXISTS idx_social_accounts_workspace ON social_accounts(workspace_id);

-- 4. Content Library (Authentic Quran, Hadith, Adhkar, Wisdom)
CREATE TABLE IF NOT EXISTS content_library (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    category VARCHAR(32) NOT NULL
        CHECK (category IN ('quran', 'hadith', 'athkar_dua', 'sermon_quote', 'general')),
    title VARCHAR(255) NOT NULL,
    body_text TEXT NOT NULL,
    source_reference VARCHAR(255) NOT NULL DEFAULT '',
    hadith_grade VARCHAR(100) NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '',
    verification_status VARCHAR(24) NOT NULL DEFAULT 'needs_review'
        CHECK (verification_status IN ('verified', 'needs_review', 'rejected')),
    publish_count INTEGER NOT NULL DEFAULT 0 CHECK (publish_count >= 0),
    last_published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_workspace_status
    ON content_library(workspace_id, verification_status);
CREATE INDEX IF NOT EXISTS idx_content_workspace_category
    ON content_library(workspace_id, category);
CREATE INDEX IF NOT EXISTS idx_content_last_published
    ON content_library(workspace_id, last_published_at ASC NULLS FIRST);

-- 5. Verification Logs (ATHAR VERIFY 3-Tier Audit Trail)
CREATE TABLE IF NOT EXISTS verification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    content_id UUID NOT NULL REFERENCES content_library(id) ON DELETE CASCADE,
    checked_by VARCHAR(32) NOT NULL CHECK (checked_by IN ('athar_verify_ai', 'human_reviewer')),
    status VARCHAR(24) NOT NULL CHECK (status IN ('verified', 'needs_review', 'rejected')),
    reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    reviewer_notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_logs_content ON verification_logs(content_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_logs_workspace ON verification_logs(workspace_id, created_at DESC);

-- 6. Card Designs (Islamic Visual Card Templates)
CREATE TABLE IF NOT EXISTS card_designs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    content_id UUID NOT NULL REFERENCES content_library(id) ON DELETE CASCADE,
    template_name VARCHAR(40) NOT NULL
        CHECK (template_name IN ('emerald_classic', 'royal_gold', 'night_serenity', 'minimal_parchment')),
    aspect_ratio VARCHAR(16) NOT NULL CHECK (aspect_ratio IN ('1:1', '4:5', '9:16')),
    custom_footer TEXT NOT NULL DEFAULT 'صدقة جارية — أثر طيب | لا ينقطع',
    rendered_image_url TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_card_designs_workspace ON card_designs(workspace_id);

-- 7. Publish Schedule (ATHAR ENGINE Queue & Recurrence)
CREATE TABLE IF NOT EXISTS publish_schedule (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    content_id UUID REFERENCES content_library(id) ON DELETE SET NULL,
    social_account_id UUID NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
    card_design_id UUID REFERENCES card_designs(id) ON DELETE SET NULL,
    scheduled_for TIMESTAMPTZ NOT NULL,
    recurrence_rule VARCHAR(32) NOT NULL DEFAULT 'once'
        CHECK (recurrence_rule IN ('once', 'daily', 'weekly', 'fajr_adhkar', 'evening_adhkar', 'friday_special')),
    status VARCHAR(24) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
    retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_schedule_workspace_status
    ON publish_schedule(workspace_id, status, scheduled_for);

-- 8. Publish Logs (Immutable Execution & Audit History)
CREATE TABLE IF NOT EXISTS publish_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    schedule_id UUID REFERENCES publish_schedule(id) ON DELETE SET NULL,
    social_account_id UUID NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
    platform_post_id VARCHAR(200) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failed')),
    error_message TEXT NOT NULL DEFAULT '',
    published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_publish_logs_workspace_time
    ON publish_logs(workspace_id, published_at DESC);
