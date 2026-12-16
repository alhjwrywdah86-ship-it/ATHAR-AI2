export type EngineStatus = 'running' | 'paused' | 'stopped';
export type ContentCategory = 'quran' | 'hadith' | 'athkar_dua' | 'sermon_quote' | 'general';
export type VerificationStatus = 'verified' | 'needs_review' | 'rejected';
export type CardTemplate = 'emerald_classic' | 'royal_gold' | 'night_serenity' | 'minimal_parchment';
export type AspectRatio = '1:1' | '4:5' | '9:16';
export type RecurrenceRule =
  | 'once'
  | 'daily'
  | 'weekly'
  | 'morning_adhkar'
  | 'fajr_adhkar'
  | 'evening_adhkar'
  | 'friday_special';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
}

export interface Workspace {
  id: string;
  owner_user_id: string;
  name: string;
  deceased_name?: string;
  dedication_note: string;
  contact_email?: string;
  timezone: string;
  engine_status: EngineStatus;
  daily_post_limit: number;
  created_at: string;
}

export interface ContentItem {
  id: string;
  workspace_id: string;
  category: ContentCategory;
  title: string;
  body_text: string;
  source_reference: string;
  hadith_grade: string;
  tags: string;
  verification_status: VerificationStatus;
  publish_count: number;
  last_published_at: string | null;
  created_at: string;
}

export interface VerificationLog {
  id: string;
  workspace_id: string;
  content_id: string;
  content_title?: string;
  content_category?: ContentCategory;
  checked_by: 'athar_verify_ai' | 'human_reviewer';
  status: VerificationStatus;
  reasons: string;
  reviewer_notes: string;
  created_at: string;
}

export interface CardDesign {
  id: string;
  workspace_id: string;
  content_id: string;
  content_title?: string;
  template_name: CardTemplate;
  aspect_ratio: AspectRatio;
  custom_footer: string;
  rendered_image_url: string;
  created_at: string;
}

export interface SocialAccount {
  id: string;
  workspace_id: string;
  platform: 'facebook' | 'instagram';
  page_id: string;
  page_name: string;
  token_hint: string;
  is_simulation?: boolean;
  token_expires_at: string | null;
  connection_status: 'connected' | 'expired' | 'disconnected';
  created_at: string;
}

export interface ScheduleItem {
  id: string;
  workspace_id: string;
  content_id: string | null;
  content_title?: string;
  content_category?: ContentCategory;
  content_verification_status?: VerificationStatus;
  social_account_id: string;
  page_id?: string;
  page_name?: string;
  platform?: string;
  card_design_id: string | null;
  card_template?: CardTemplate;
  scheduled_for: string;
  recurrence_rule: RecurrenceRule;
  status: 'pending' | 'processing' | 'published' | 'failed' | 'cancelled';
  retry_count: number;
  created_at: string;
}

export interface PublishLog {
  id: string;
  workspace_id: string;
  schedule_id: string | null;
  social_account_id: string;
  page_name?: string;
  platform?: string;
  content_title?: string;
  content_category?: ContentCategory;
  recurrence_rule?: RecurrenceRule;
  platform_post_id: string;
  status: 'success' | 'failed';
  error_message: string;
  published_at: string;
}

export interface DashboardData {
  workspace: Workspace;
  kpis: {
    total_library: number;
    verified_count: number;
    needs_review_count: number;
    rejected_count: number;
    scheduled_count: number;
    published_count: number;
    failed_count: number;
    connected_pages: number;
    published_today: number;
    daily_post_limit: number;
    last_published_at: string | null;
  };
  health: {
    engine: EngineStatus;
    facebook_connected: boolean;
    database: string;
    scheduler: string;
    ai_verifier: string;
  };
  categories: Array<{ category: ContentCategory; count: number }>;
  recent_logs: PublishLog[];
}

export const CATEGORY_LABELS: Record<ContentCategory, string> = {
  quran: 'القرآن الكريم',
  hadith: 'الحديث الشريف',
  athkar_dua: 'الأذكار والأدعية',
  sermon_quote: 'المواعظ والحكم',
  general: 'منشورات عامة'
};

export const STATUS_LABELS: Record<VerificationStatus, string> = {
  verified: 'موثق',
  needs_review: 'يحتاج مراجعة',
  rejected: 'غير معتمد'
};

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  once: 'مرة واحدة',
  daily: 'نشر يومي',
  weekly: 'نشر أسبوعي',
  morning_adhkar: 'أذكار الصباح (يومي)',
  fajr_adhkar: 'أذكار الفجر (يومي)',
  evening_adhkar: 'أذكار المساء (يومي)',
  friday_special: 'سنن يوم الجمعة (أسبوعي)'
};
