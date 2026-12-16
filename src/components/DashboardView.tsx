import React, { useEffect, useState } from 'react';
import { Play, Pause, Square, RotateCcw, RefreshCw, Sparkles, Save } from 'lucide-react';
import { CATEGORY_LABELS, DashboardData } from '../types';

interface WorkspaceSettingsPayload {
  name: string;
  deceased_name: string;
  dedication_note: string;
  contact_email: string;
  update_account_email?: boolean;
  timezone: string;
  daily_post_limit: number;
}

interface DashboardViewProps {
  data: DashboardData | null;
  loading: boolean;
  userEmail: string;
  onEngineAction: (action: 'start' | 'pause' | 'resume' | 'stop' | 'retry_failed') => Promise<void>;
  onUpdateSettings: (payload: WorkspaceSettingsPayload) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNavigateTab: (tab: string) => void;
}

function formatDateTimeAr(iso: string | null): string {
  if (!iso) return 'لا يوجد بعد';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function buildDuaPresets(deceasedName: string, workspaceName: string): Array<{ label: string; text: string }> {
  const person = deceasedName.trim();
  const wsTitle = workspaceName.trim() || 'أثر';
  if (person) {
    return [
      {
        label: 'دعاء شامل للفقيد',
        text: `صدقة جارية على روح ${person} — اللهم اغفر له وارحمه، وعافه واعف عنه، وأكرم نزله، ووسّع مدخله، واجعل هذا العمل نوراً وأثراً لا ينقطع في ميزان حسناته.`
      },
      {
        label: 'دعاء قصير مؤثر',
        text: `صدقة جارية عن ${person} رحمه الله — اللهم آنس وحشته وأنِر قبره وتقبّل كل حرف وذكر في صحائف أعماله.`
      },
      {
        label: 'دعاء للوالدين / العائلة',
        text: `صدقة جارية على روح ${person} — اللهم ارحمهما كما ربّياني صغيراً، واجمعنا بهما في الفردوس الأعلى من غير حساب ولا سابق عذاب.`
      },
      {
        label: 'صيغة مخصصة للبطاقات',
        text: `${wsTitle} · صدقة جارية على روح ${person} — لا تنسوه من صالح دعائكم.`
      }
    ];
  }
  return [
    {
      label: 'صدقة جارية عامة',
      text: 'صدقة جارية لوجه الله الكريم — اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع إلى يوم الدين.'
    },
    {
      label: 'دعاء للوالدين والأهل',
      text: 'صدقة جارية عنّي وعن والديّ وأهلي والمسلمين أجمعين — اللهم اغفر لنا وارحمنا وتقبّل منا صالح الأعمال.'
    },
    {
      label: 'دعاء لفقيد',
      text: 'صدقة جارية على روح الفقيد — اللهم اغفر له وارحمه وعافه واعف عنه واجعل قبره روضة من رياض الجنة.'
    },
    {
      label: 'صيغة مخصصة للبطاقات',
      text: `${wsTitle} · اجعل الخير أثراً لا ينقطع — انشرها بنية الصدقة الجارية.`
    }
  ];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  loading,
  userEmail,
  onEngineAction,
  onUpdateSettings,
  onRefresh,
  onNavigateTab
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [wsName, setWsName] = useState('');
  const [deceasedName, setDeceasedName] = useState('');
  const [dedicationNote, setDedicationNote] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [syncAccountEmail, setSyncAccountEmail] = useState(false);
  const [timezone, setTimezone] = useState('Asia/Aden');
  const [dailyLimit, setDailyLimit] = useState(6);
  const [presetIdx, setPresetIdx] = useState(0);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!data?.workspace) return;
    setWsName(data.workspace.name || '');
    setDeceasedName(data.workspace.deceased_name || '');
    setDedicationNote(data.workspace.dedication_note || '');
    setContactEmail(data.workspace.contact_email || userEmail || '');
    setTimezone(data.workspace.timezone || 'Asia/Aden');
    setDailyLimit(data.workspace.daily_post_limit || 6);
  }, [data?.workspace, userEmail]);

  async function trigger(action: 'start' | 'pause' | 'resume' | 'stop' | 'retry_failed') {
    setBusyAction(action);
    try {
      await onEngineAction(action);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = wsName.trim();
    const cleanEmail = contactEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setSettingsFeedback({ ok: false, msg: 'يرجى إدخال اسم المساحة / المنصة (حرفان على الأقل)' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSettingsFeedback({ ok: false, msg: 'يرجى إدخال بريد إلكتروني صحيح الصيغة' });
      return;
    }

    setSavingSettings(true);
    setSettingsFeedback(null);
    try {
      await onUpdateSettings({
        name: cleanName,
        deceased_name: deceasedName.trim(),
        dedication_note: dedicationNote.trim(),
        contact_email: cleanEmail,
        update_account_email: syncAccountEmail,
        timezone: timezone || 'Asia/Aden',
        daily_post_limit: Math.min(50, Math.max(1, Number(dailyLimit) || 6))
      });
      setSettingsFeedback({ ok: true, msg: 'تم حفظ بيانات المساحة والإعدادات في قاعدة البيانات السحابية بنجاح' });
    } catch (err) {
      setSettingsFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'تعذر حفظ بيانات المساحة'
      });
    } finally {
      setSavingSettings(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white border border-emerald-950/10 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-emerald-950/10 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-emerald-950/10 rounded-xl p-8 text-center">
        <p className="text-slate-600">تعذر تحميل بيانات لوحة التحكم.</p>
        <button
          onClick={onRefresh}
          className="mt-4 px-4 py-2 text-sm font-medium bg-[#14532d] text-white rounded-lg"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const { workspace, kpis, health, categories, recent_logs } = data;
  const engineLabel =
    health.engine === 'running'
      ? 'يعمل بانتظام'
      : health.engine === 'paused'
        ? 'متوقف مؤقتاً'
        : 'متوقف';

  const engineColor =
    health.engine === 'running'
      ? 'text-[#16A34A]'
      : health.engine === 'paused'
        ? 'text-[#B45309]'
        : 'text-[#DC2626]';

  return (
    <div className="space-y-6">
      {/* Dedication & Quick Engine Bar */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>مساحة الصدقة الجارية</span>
              <span aria-hidden="true">·</span>
              <span>المنطقة الزمنية: {workspace.timezone}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${engineColor}`}>حالة المحرك: {engineLabel}</span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 font-cairo">{workspace.name}</h2>
            {workspace.deceased_name && (
              <div className="inline-flex items-center px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#14532d]">
                إهداء الصدقة الجارية على روح: {workspace.deceased_name}
              </div>
            )}
            <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
              {workspace.dedication_note || 'صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع'}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>
                البريد المرتبط:{' '}
                <strong dir="ltr" className="font-mono-nums text-slate-700">
                  {workspace.contact_email || userEmail || 'غير محدد'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>الحد اليومي: {workspace.daily_post_limit} منشورات</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {health.engine !== 'running' ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => trigger(health.engine === 'paused' ? 'resume' : 'start')}
                className="px-4 py-2 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{health.engine === 'paused' ? 'استئناف النشر' : 'تشغيل النشر'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => trigger('pause')}
                className="px-4 py-2 text-xs font-semibold bg-[#b45309] hover:bg-[#92400e] text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>إيقاف مؤقت</span>
              </button>
            )}

            <button
              type="button"
              disabled={busyAction !== null || health.engine === 'stopped'}
              onClick={() => trigger('stop')}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>إيقاف</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => trigger('retry_failed')}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة محاولة الفاشلة</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors shrink-0"
              title="تحديث البيانات"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <p className="text-xs text-slate-500">إجمالي المكتبة</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums font-mono-nums">
            {kpis.total_library}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            موثق: <span className="text-[#16A34A] font-semibold">{kpis.verified_count}</span> · للمراجعة:{' '}
            <span className="text-[#B45309] font-semibold">{kpis.needs_review_count}</span>
          </p>
        </div>

        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <p className="text-xs text-slate-500">المنشورات المجدولة</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums font-mono-nums">
            {kpis.scheduled_count}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            الصفحات المرتبطة: <span className="font-semibold text-slate-800">{kpis.connected_pages}</span>
          </p>
        </div>

        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <p className="text-xs text-slate-500">المنشورات المنشورة</p>
          <p className="mt-2 text-3xl font-bold text-[#14532d] tabular-nums font-mono-nums">
            {kpis.published_count}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            فاشلة: <span className="text-[#DC2626] font-semibold">{kpis.failed_count}</span>
          </p>
        </div>

        <div className="bg-white border border-emerald-950/10 rounded-xl p-5">
          <p className="text-xs text-slate-500">معدل النشر اليومي</p>
          <p className="mt-2 text-3xl font-bold text-slate-900 tabular-nums font-mono-nums">
            {kpis.published_today} / {kpis.daily_post_limit}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 truncate">
            آخر نشر: {formatDateTimeAr(kpis.last_published_at)}
          </p>
        </div>
      </section>

      {/* White-Label Workspace & Dedication Customization Form */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">
            تخصيص بيانات مساحة الصدقة الجارية والفقيد (إعدادات العميل)
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            عدّل اسم المساحة واسم الفقيد وعبارة الإهداء والبريد الإلكتروني والمنطقة الزمنية بحرية دون لمس الكود.
          </p>
        </div>

        <form onSubmit={handleSaveSettings} noValidate className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">اسم المساحة / المنصة</label>
              <input
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="مثال: أثر طيب | صدقة جارية"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">اسم الفقيد / المهدى إليه</label>
              <input
                type="text"
                value={deceasedName}
                onChange={(e) => setDeceasedName(e.target.value)}
                placeholder="مثال: المرحوم بإذن الله ... (اختياري)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-medium text-slate-700">عبارة الإهداء / الدعاء</label>
              <div className="flex items-center gap-2">
                <select
                  value={presetIdx}
                  onChange={(e) => setPresetIdx(Number(e.target.value))}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0}>دعاء شامل للفقيد / الصدقة</option>
                  <option value={1}>دعاء قصير مؤثر</option>
                  <option value={2}>دعاء للوالدين والعائلة</option>
                  <option value={3}>صيغة مخصصة للبطاقات</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const list = buildDuaPresets(deceasedName, wsName);
                    setDedicationNote((list[presetIdx] || list[0]).text);
                  }}
                  className="px-3 py-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#14532d]" />
                  <span>توليد صيغة دعاء جاهزة</span>
                </button>
              </div>
            </div>
            <textarea
              rows={3}
              value={dedicationNote}
              onChange={(e) => setDedicationNote(e.target.value)}
              placeholder="اكتب عبارة الإهداء والدعاء..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                البريد الإلكتروني للحساب / الإشعارات
              </label>
              <input
                type="email"
                dir="ltr"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-left"
              />
              <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncAccountEmail}
                  onChange={(e) => setSyncAccountEmail(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>تحديث بريد تسجيل الدخول للحساب أيضاً</span>
              </label>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">المنطقة الزمنية</label>
              <select
                dir="ltr"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-left"
              >
                {['Asia/Aden', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Africa/Cairo', 'UTC'].map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">الحد اليومي للنشر</label>
              <input
                type="number"
                dir="ltr"
                min={1}
                max={50}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-nums text-left"
              />
            </div>
          </div>

          {settingsFeedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                settingsFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {settingsFeedback.msg}
            </div>
          )}

          <button
            type="submit"
            disabled={savingSettings}
            className="w-full sm:w-auto px-5 py-2.5 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] disabled:opacity-60 text-white rounded-lg inline-flex items-center justify-center gap-2"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingSettings ? 'جاري حفظ التعديلات...' : 'حفظ بيانات المساحة والإعدادات'}</span>
          </button>
        </form>
      </section>

      {/* System Health + Category Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-emerald-950/10 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            جاهزية مكونات المنصة
          </h3>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-600">محرك النشر الآلي</dt>
              <dd className={`font-semibold ${engineColor}`}>{engineLabel}</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-600">الاتصال بصفحات فيسبوك</dt>
              <dd className={`font-semibold ${health.facebook_connected ? 'text-[#16A34A]' : 'text-[#B45309]'}`}>
                {health.facebook_connected ? 'متصل وجاهز' : 'لا توجد صفحة مرتبطة'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-600">قاعدة البيانات</dt>
              <dd className="font-semibold text-[#16A34A]">متصلة ومستقرة</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-600">نظام الجدولة التلقائي</dt>
              <dd className="font-semibold text-[#16A34A]">يعمل في الخلفية</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-slate-600">مزود التدقيق الشرعي</dt>
              <dd className="font-mono-nums text-xs font-semibold text-slate-800">{health.ai_verifier}</dd>
            </div>
          </dl>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('verifier')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              مراجعة المعلّق ({kpis.needs_review_count})
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('cards')}
              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              تصميم بطاقة دعوية
            </button>
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-emerald-950/10 rounded-xl p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">توزيع المكتبة الإيمانية وآخر العمليات</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="text-xs font-semibold text-[#14532d] hover:underline whitespace-nowrap shrink-0"
            >
              عرض السجل الكامل
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 pb-5 border-b border-slate-100">
            {categories.map((c) => (
              <div key={c.category} className="py-2 px-3 bg-[#f5f7f6] rounded-lg flex items-center justify-between">
                <span className="text-xs text-slate-700">{CATEGORY_LABELS[c.category] || c.category}</span>
                <span className="text-sm font-bold text-slate-900 tabular-nums font-mono-nums">{c.count}</span>
              </div>
            ))}
          </div>

          <div className="mt-4">
            {recent_logs.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">لم تُنفذ عمليات نشر بعد في هذه المساحة.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-100">
                      <th className="py-2 font-medium">الصفحة</th>
                      <th className="py-2 font-medium">الحالة</th>
                      <th className="py-2 font-medium">المرجع</th>
                      <th className="py-2 font-medium text-left">الوقت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recent_logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 font-medium text-slate-800">{log.page_name || 'صفحة مرتبطة'}</td>
                        <td className="py-2.5">
                          <span
                            className={`font-semibold ${
                              log.status === 'success' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                            }`}
                          >
                            {log.status === 'success' ? 'تم النشر' : 'فشل'}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-500 font-mono-nums truncate max-w-[140px]">
                          {log.platform_post_id || log.error_message || '—'}
                        </td>
                        <td className="py-2.5 text-slate-500 text-left tabular-nums">
                          {formatDateTimeAr(log.published_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
