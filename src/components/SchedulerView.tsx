import React, { useState } from 'react';
import { Link2, PlugZap, Trash2, CalendarClock, Send, Eye, EyeOff, Pencil, Play } from 'lucide-react';
import { apiRequest } from '../api';
import {
  CATEGORY_LABELS,
  CardDesign,
  ContentItem,
  RECURRENCE_LABELS,
  RecurrenceRule,
  ScheduleItem,
  SocialAccount
} from '../types';

interface SchedulerViewProps {
  workspaceId: string;
  token: string;
  accounts: SocialAccount[];
  schedules: ScheduleItem[];
  items: ContentItem[];
  cards: CardDesign[];
  attachedCardId: string | null;
  onClearAttachedCard: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface TestPostResponse {
  ok: boolean;
  status_code: number;
  mode: string;
  post_id: string;
  message: string;
}

const REAL_PILOT_PAGE_ID = '1451526404715614';
const REAL_PILOT_PAGE_NAME = 'أثر طيب - لا ينقطع';

function formatAdenDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Asia/Aden',
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function utcIsoToAdenInput(iso?: string): string {
  const base = iso ? new Date(iso) : new Date(Date.now() + 3600 * 1000);
  const valid = Number.isNaN(base.getTime()) ? new Date(Date.now() + 3600 * 1000) : base;
  const shifted = new Date(valid.getTime() + 3 * 3600 * 1000);
  return shifted.toISOString().slice(0, 16);
}

function adenInputToUtcIso(localVal: string): string {
  if (!localVal) return new Date(Date.now() + 3600 * 1000).toISOString();
  const parsed = new Date(`${localVal}:00+03:00`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + 3600 * 1000).toISOString();
  }
  return parsed.toISOString();
}

function isAccountPendingToken(acc: SocialAccount): boolean {
  return acc.connection_status === 'disconnected' || String(acc.token_hint || '').includes('بانتظار');
}

export const SchedulerView: React.FC<SchedulerViewProps> = ({
  workspaceId,
  token,
  accounts,
  schedules,
  items,
  cards,
  attachedCardId,
  onClearAttachedCard,
  onRefresh,
  onNotify
}) => {
  // Social connection / edit form
  const [platform, setPlatform] = useState<'facebook' | 'instagram'>('facebook');
  const [pageId, setPageId] = useState(REAL_PILOT_PAGE_ID);
  const [pageName, setPageName] = useState(REAL_PILOT_PAGE_NAME);
  const [accessToken, setAccessToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectFeedback, setConnectFeedback] = useState<{ msg: string; isError: boolean } | null>(null);

  // Direct live test post panel
  const [testAccountId, setTestAccountId] = useState<string>(accounts[0]?.id || '__draft__');
  const [testMessage, setTestMessage] = useState<string>(
    'أثر طيب - لا ينقطع: منشور تجريبي مباشر عبر منصة أثر للتحقق من الربط مع فيسبوك.'
  );
  const [testingPost, setTestingPost] = useState(false);
  const [testResult, setTestResult] = useState<TestPostResponse | null>(null);

  // Schedule creation / edit form (strictly verified content only)
  const verifiedItems = items.filter((i) => i.verification_status === 'verified');
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [selectedContentId, setSelectedContentId] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id || '');
  const [selectedCardId, setSelectedCardId] = useState<string>(attachedCardId || '');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('daily');
  const [scheduledFor, setScheduledFor] = useState<string>(() => utcIsoToAdenInput());
  const [scheduling, setScheduling] = useState(false);
  const [processingDue, setProcessingDue] = useState(false);

  function normalizePageId(raw: string): string {
    const map: Record<string, string> = {
      '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
      '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
      '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
      '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
    };
    return raw.replace(/[٠-٩۰-۹]/g, (c) => map[c] || c).replace(/\s+/g, '').trim();
  }

  async function handleConnectPage(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    const cleanPageId = normalizePageId(pageId);
    const cleanPageName = pageName.trim() || REAL_PILOT_PAGE_NAME;
    const cleanToken = accessToken.replace(/\s+/g, '').trim();

    setPageId(cleanPageId);
    setPageName(cleanPageName);
    setAccessToken(cleanToken);

    if (!/^\d{5,32}$/.test(cleanPageId)) {
      const msg = 'يرجى إدخال معرّف الصفحة الرقمي الصحيح (أرقام فقط، مثل: 1451526404715614)';
      setConnectFeedback({ msg, isError: true });
      onNotify(msg, true);
      return;
    }
    if (!cleanToken || cleanToken.length < 8) {
      const msg = 'يرجى إدخال رمز الوصول الممدد الحقيقي (Extended Page Access Token) غير فارغ';
      setConnectFeedback({ msg, isError: true });
      onNotify(msg, true);
      return;
    }

    setConnectFeedback(null);
    setConnecting(true);
    try {
      const res = await apiRequest<{ account?: SocialAccount; message?: string }>(
        `/api/v1/workspaces/${workspaceId}/social-accounts`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            account_id: editingAccountId || undefined,
            platform,
            page_id: cleanPageId,
            page_name: cleanPageName,
            access_token: cleanToken
          })
        }
      );
      setPageId(cleanPageId);
      setPageName(res.account?.page_name || cleanPageName);
      setAccessToken('');
      setEditingAccountId(null);
      if (res.account?.id) {
        setTestAccountId(res.account.id);
        setSelectedAccountId(res.account.id);
      }
      const okMsg = 'تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية';
      setConnectFeedback({
        msg: `${okMsg} (${res.account?.token_hint || 'EAA••••'})`,
        isError: false
      });
      onNotify(okMsg);
      await onRefresh();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'فشل ربط الصفحة';
      setConnectFeedback({ msg: errMsg, isError: true });
      onNotify(errMsg, true);
    } finally {
      setConnecting(false);
    }
  }

  function handleStartEditAccount(acc: SocialAccount) {
    setEditingAccountId(acc.id);
    setPlatform(acc.platform);
    setPageId(acc.page_id || REAL_PILOT_PAGE_ID);
    setPageName(acc.page_name || REAL_PILOT_PAGE_NAME);
    setAccessToken('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleDirectTestPost(overrideAccountId?: string) {
    const targetId = overrideAccountId || testAccountId;
    const useDraft = targetId === '__draft__' || !targetId;
    const targetAcc = !useDraft ? accounts.find((a) => a.id === targetId) : undefined;
    const cleanMsg =
      testMessage.trim() || 'أثر طيب - لا ينقطع: منشور تجريبي مباشر عبر منصة أثر للتحقق من الربط مع فيسبوك.';

    if (useDraft && (!pageId.trim() || !accessToken.trim())) {
      setTestResult({
        ok: false,
        status_code: 400,
        mode: 'validation',
        post_id: '',
        message: 'يرجى اختيار صفحة محفوظة أو إدخال معرّف الصفحة ورمز الوصول في النموذج أولاً.'
      });
      return;
    }

    setTestingPost(true);
    try {
      const payload: Record<string, string> = {
        message: cleanMsg,
        platform: targetAcc ? targetAcc.platform : platform
      };
      if (targetAcc) {
        payload.account_id = targetAcc.id;
        payload.page_id = targetAcc.page_id;
      } else {
        payload.page_id = pageId.trim();
        payload.access_token = accessToken.trim();
      }

      const res = await apiRequest<TestPostResponse>(
        `/api/v1/workspaces/${workspaceId}/social-accounts/test-post`,
        token,
        {
          method: 'POST',
          body: JSON.stringify(payload)
        }
      );
      setTestResult({
        ok: Boolean(res.ok),
        status_code: res.status_code || (res.ok ? 200 : 400),
        mode: res.mode || 'live_meta',
        post_id: res.post_id || '',
        message: res.message || (res.ok ? 'تم إرسال المنشور التجريبي بنجاح' : 'فشل الاختبار')
      });
      onNotify(res.message || 'تم تنفيذ المنشور التجريبي', !res.ok);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تنفيذ المنشور التجريبي';
      setTestResult({
        ok: false,
        status_code: 400,
        mode: 'error',
        post_id: '',
        message: msg
      });
      onNotify(msg, true);
    } finally {
      setTestingPost(false);
    }
  }

  async function handleDeleteAccount(accountId: string) {
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/social-accounts/${accountId}`, token, {
        method: 'DELETE'
      });
      onNotify('تم فصل الصفحة وحذف رمزها المشفر');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حذف الحساب', true);
    }
  }

  function handleStartEditSchedule(s: ScheduleItem) {
    setEditingScheduleId(s.id);
    setSelectedAccountId(s.social_account_id || accounts[0]?.id || '');
    setSelectedContentId(s.content_id || '');
    setRecurrence(s.recurrence_rule || 'daily');
    setScheduledFor(utcIsoToAdenInput(s.scheduled_for));
  }

  async function handleSaveOrPublishSchedule(publishNow: boolean) {
    const targetAccountId = selectedAccountId || accounts[0]?.id;
    if (!targetAccountId) {
      onNotify('يرجى ربط الصفحة الحقيقية (1451526404715614) أولاً', true);
      return;
    }
    if (verifiedItems.length === 0) {
      onNotify('لا يوجد محتوى معتمد شرعياً (موثق) للنشر في المكتبة', true);
      return;
    }
    setScheduling(true);
    try {
      const scheduledIso = adenInputToUtcIso(scheduledFor);
      if (editingScheduleId && !publishNow) {
        await apiRequest(`/api/v1/workspaces/${workspaceId}/schedules/${editingScheduleId}`, token, {
          method: 'PATCH',
          body: JSON.stringify({
            content_id: selectedContentId || null,
            social_account_id: targetAccountId,
            card_design_id: selectedCardId || attachedCardId || null,
            scheduled_for: scheduledIso,
            recurrence_rule: recurrence,
            status: 'pending'
          })
        });
        onNotify('تم تحديث قاعدة الجدولة على الخادم بنجاح');
      } else {
        const res = await apiRequest<{ execution?: { success: boolean; message: string } }>(
          `/api/v1/workspaces/${workspaceId}/schedules`,
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              content_id: selectedContentId || null,
              social_account_id: targetAccountId,
              card_design_id: selectedCardId || attachedCardId || null,
              scheduled_for: scheduledIso,
              recurrence_rule: recurrence,
              publish_now: publishNow
            })
          }
        );
        if (publishNow && res.execution) {
          onNotify(res.execution.message, !res.execution.success);
        } else {
          onNotify('تمت جدولة المنشور في محرك أثر الآلي بنجاح');
        }
      }
      if (attachedCardId) onClearAttachedCard();
      setSelectedCardId('');
      setEditingScheduleId(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل حفظ مهمة الجدولة', true);
    } finally {
      setScheduling(false);
    }
  }

  async function handleProcessDueNow() {
    setProcessingDue(true);
    try {
      const res = await apiRequest<{ processed?: number; published?: number; failed?: number }>(
        `/api/v1/workspaces/${workspaceId}/schedules/process-due`,
        token,
        { method: 'POST' }
      );
      onNotify(
        `تم فحص المستحقات: معالجة ${res.processed || 0} · نُشر ${res.published || 0} · فشل ${res.failed || 0}`,
        (res.failed || 0) > 0 && (res.published || 0) === 0
      );
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تشغيل فحص المستحقات', true);
    } finally {
      setProcessingDue(false);
    }
  }

  async function handlePublishNow(scheduleId: string) {
    try {
      const res = await apiRequest<{ success: boolean; message: string }>(
        `/api/v1/workspaces/${workspaceId}/schedules/${scheduleId}/publish-now`,
        token,
        { method: 'POST' }
      );
      onNotify(res.message, !res.success);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل النشر الفوري', true);
    }
  }

  async function handleDeleteSchedule(scheduleId: string) {
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/schedules/${scheduleId}`, token, {
        method: 'DELETE'
      });
      if (editingScheduleId === scheduleId) {
        setEditingScheduleId(null);
      }
      onNotify('تم إلغاء وحذف مهمة الجدولة');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر الإلغاء', true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Grid: Connect Real Page Form + Direct Live Test Post */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#14532d]" />
                <span>
                  {editingAccountId
                    ? 'تحديث بيانات صفحة أثر طيب والرمز الممدد'
                    : 'ربط وحفظ صفحة فيسبوك الحقيقية (Meta Graph API v21.0)'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                تُشفر جميع رموز الوصول على الخادم السحابي ولا يُعرض الرمز كاملاً بعد الحفظ.
              </p>
            </div>
            {editingAccountId && (
              <button
                type="button"
                onClick={() => {
                  setEditingAccountId(null);
                  setPageId(REAL_PILOT_PAGE_ID);
                  setPageName(REAL_PILOT_PAGE_NAME);
                  setAccessToken('');
                }}
                className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg shrink-0"
              >
                إلغاء التعديل
              </button>
            )}
          </div>

          <form onSubmit={handleConnectPage} noValidate className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">المنصة</label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as 'facebook' | 'instagram')}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="facebook">Facebook Page</option>
                  <option value="instagram">Instagram Business</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  معرّف الصفحة الرقمي (Page ID)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  dir="ltr"
                  value={pageId}
                  onChange={(e) => setPageId(e.target.value)}
                  placeholder={REAL_PILOT_PAGE_ID}
                  className="w-full px-3 py-2 text-xs text-left bg-white border border-slate-300 rounded-lg font-mono-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                اسم الصفحة (اختياري — الافتراضي: {REAL_PILOT_PAGE_NAME})
              </label>
              <input
                type="text"
                autoComplete="off"
                value={pageName}
                onChange={(e) => setPageName(e.target.value)}
                placeholder={REAL_PILOT_PAGE_NAME}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                رمز الوصول الممدد (Extended Page Access Token)
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  dir="ltr"
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder="EAA..."
                  className="flex-1 px-3 py-2 text-xs text-left bg-white border border-slate-300 rounded-lg font-mono-nums"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg flex items-center gap-1 shrink-0"
                >
                  {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showToken ? 'إخفاء' : 'إظهار'}</span>
                </button>
              </div>
            </div>

            {connectFeedback && (
              <div
                className={`p-3 rounded-lg border text-xs font-semibold ${
                  connectFeedback.isError
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                }`}
              >
                {connectFeedback.msg}
              </div>
            )}

            <button
              type="submit"
              disabled={connecting}
              className="w-full min-h-[44px] py-2.5 px-4 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] disabled:opacity-70 text-white rounded-lg flex items-center justify-center"
            >
              {connecting ? 'جاري الربط والحفظ...' : 'ربط وحفظ الصفحة'}
            </button>
          </form>
        </section>

        {/* Direct Test Post Panel */}
        <section className="lg:col-span-6 bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <PlugZap className="w-4 h-4 text-[#b45309]" />
              <span>اختبار منشور تجريبي مباشر</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              يرسل طلباً فورياً إلى Meta Graph API v21.0 لصفحة «أثر طيب - لا ينقطع» ({REAL_PILOT_PAGE_ID}).
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">الصفحة المستهدفة للاختبار</label>
              <select
                value={testAccountId}
                onChange={(e) => setTestAccountId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.page_name || REAL_PILOT_PAGE_NAME} ({acc.page_id})
                  </option>
                ))}
                <option value="__draft__">استخدام المعرّف والرمز المدخلين في النموذج</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">نص المنشور التجريبي</label>
              <textarea
                rows={3}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="button"
              disabled={testingPost}
              onClick={() => handleDirectTestPost()}
              className="w-full py-2.5 px-4 text-xs font-semibold bg-[#b45309] hover:bg-[#92400e] text-white rounded-lg"
            >
              {testingPost ? 'جاري إرسال الاختبار المباشر...' : 'اختبار منشور تجريبي مباشر'}
            </button>

            {testResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs space-y-1 ${
                  testResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="font-bold">
                  حالة الطلب: {testResult.ok ? 'نجاح' : 'خطأ'} (رمز الاستجابة: {testResult.status_code}) ·{' '}
                  {testResult.mode === 'simulation' ? 'وضع المحاكاة' : 'نشر فعلي عبر Meta Graph API'}
                </div>
                <div>رسالة الخادم: {testResult.message}</div>
                {testResult.post_id && (
                  <div className="font-mono-nums">معرّف المنشور (post_id): {testResult.post_id}</div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Connected Pages List */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
          الصفحات المرتبطة ({accounts.length})
        </h3>
        {accounts.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            لم يتم ربط أي صفحة بعد. أضف معرّف الصفحة ({REAL_PILOT_PAGE_ID}) والتوكن من النموذج أعلاه.
          </p>
        ) : (
          <div className="space-y-3 mt-3">
            {accounts.map((acc) => {
              const pendingToken = isAccountPendingToken(acc);
              return (
                <div
                  key={acc.id}
                  className="p-4 border border-emerald-950/10 rounded-xl bg-slate-50/60 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">{acc.page_name || REAL_PILOT_PAGE_NAME}</p>
                      <p className="text-xs text-slate-500 font-mono-nums mt-0.5">
                        {acc.platform} · Page ID: {acc.page_id} · {acc.token_hint}
                      </p>
                    </div>
                    <span className={`text-xs font-bold ${pendingToken ? 'text-[#B45309]' : 'text-[#16A34A]'}`}>
                      {pendingToken ? 'بانتظار حفظ الرمز الممدد (EAA...)' : 'مرتبط حقيقي · جاهز للنشر'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={testingPost}
                      onClick={() => handleDirectTestPost(acc.id)}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg flex items-center gap-1 whitespace-nowrap"
                    >
                      <PlugZap className="w-3.5 h-3.5" />
                      <span>اختبار منشور تجريبي مباشر</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEditAccount(acc)}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 rounded-lg flex items-center gap-1 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تحديث الرمز الممدد</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(acc.id)}
                      className="px-3 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg flex items-center gap-1 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Create / Update Schedule (Verified Content Only) */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#14532d]" />
              <span>
                {editingScheduleId
                  ? 'تحديث مهمة الجدولة الآلية'
                  : 'إنشاء قاعدة جدولة جديدة للنشر الآلي (ATHAR ENGINE)'}
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              يختار المحرك المحتوى الموثق فقط ويتجنب تكرار آخر المنشورات، وتُحسب المواعيد بتوقيت Asia/Aden.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {editingScheduleId && (
              <button
                type="button"
                onClick={() => {
                  setEditingScheduleId(null);
                  setSelectedContentId('');
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
              >
                إلغاء التعديل
              </button>
            )}
            {(selectedCardId || attachedCardId) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCardId('');
                  onClearAttachedCard();
                }}
                className="text-xs text-[#b45309] font-semibold hover:underline"
              >
                بطاقة مرفقة جاهزة (إزالة الإرفاق)
              </button>
            )}
          </div>
        </div>

        {verifiedItems.length === 0 && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
            تنبيه: لا يوجد نص معتمد شرعياً (موثق) في مكتبة المحتوى حالياً. يرجى اعتماد نص واحد على الأقل من تبويب
            «مكتبة المحتوى» أو «المدقق الشرعي» لتفعيل الجدولة والنشر الآلي.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">الصفحة المستهدفة</label>
            <select
              value={selectedAccountId || accounts[0]?.id || ''}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.page_name || REAL_PILOT_PAGE_NAME} ({acc.page_id})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              المحتوى الموثق ({verifiedItems.length} متاح)
            </label>
            <select
              value={selectedContentId}
              onChange={(e) => setSelectedContentId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">اختيار ذكي تلقائي (الأقل نشراً والأقدم من الموثق)</option>
              {verifiedItems.map((item) => (
                <option key={item.id} value={item.id}>
                  [{CATEGORY_LABELS[item.category] || item.category}] {item.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">نمط التكرار</label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceRule)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {Object.entries(RECURRENCE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">وقت النشر (Asia/Aden)</label>
            <input
              type="datetime-local"
              dir="ltr"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono-nums"
            />
          </div>
        </div>

        {cards.length > 0 && (
          <div className="max-w-md">
            <label className="block text-xs font-medium text-slate-700 mb-1">إرفاق بطاقة مصممة (اختياري)</label>
            <select
              value={selectedCardId || attachedCardId || ''}
              onChange={(e) => setSelectedCardId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="">نشر نصي فقط بدون صورة</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.content_title || 'بطاقة'} · {c.template_name} ({c.aspect_ratio})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={scheduling || verifiedItems.length === 0 || accounts.length === 0}
            onClick={() => handleSaveOrPublishSchedule(false)}
            className="px-4 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-900 rounded-lg whitespace-nowrap shrink-0"
          >
            {editingScheduleId ? 'حفظ تعديلات الجدولة' : 'حفظ الجدولة في الخادم'}
          </button>
          {!editingScheduleId && (
            <button
              type="button"
              disabled={scheduling || verifiedItems.length === 0 || accounts.length === 0}
              onClick={() => handleSaveOrPublishSchedule(true)}
              className="px-4 py-2 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>نشر فوري الآن</span>
            </button>
          )}
        </div>
      </section>

      {/* Schedule Queue Table */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">طابور النشر الآلي ({schedules.length})</h3>
          <button
            type="button"
            disabled={processingDue}
            onClick={handleProcessDueNow}
            className="px-3 py-1.5 text-xs font-semibold bg-[#b45309] hover:bg-[#92400e] disabled:opacity-50 text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{processingDue ? 'جاري الفحص...' : 'فحص وتشغيل المستحقات الآن'}</span>
          </button>
        </div>

        {schedules.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">لا توجد مهام مجدولة حالياً.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-100">
                  <th className="py-2.5 font-medium">المحتوى</th>
                  <th className="py-2.5 font-medium">الصفحة</th>
                  <th className="py-2.5 font-medium">التكرار</th>
                  <th className="py-2.5 font-medium">موعد التنفيذ (Asia/Aden)</th>
                  <th className="py-2.5 font-medium">الحالة</th>
                  <th className="py-2.5 font-medium text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 font-medium text-slate-900">
                      {s.content_title || 'اختيار ذكي تلقائي (من الموثق)'}
                    </td>
                    <td className="py-3 text-slate-700 font-medium">
                      {s.page_name || REAL_PILOT_PAGE_NAME}
                      {s.page_id ? ` (${s.page_id})` : ''}
                    </td>
                    <td className="py-3 text-slate-600">{RECURRENCE_LABELS[s.recurrence_rule] || s.recurrence_rule}</td>
                    <td className="py-3 text-slate-600 tabular-nums">{formatAdenDateTime(s.scheduled_for)}</td>
                    <td className="py-3">
                      <span
                        className={`font-semibold ${
                          s.status === 'published'
                            ? 'text-[#16A34A]'
                            : s.status === 'failed'
                              ? 'text-[#DC2626]'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {s.status === 'published'
                          ? 'منشور'
                          : s.status === 'failed'
                            ? 'فشل'
                            : s.status === 'pending'
                              ? 'قيد الانتظار'
                              : s.status}
                      </span>
                    </td>
                    <td className="py-3 text-left">
                      <div className="inline-flex items-center gap-2">
                        {s.status !== 'published' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePublishNow(s.id)}
                              className="text-[#14532d] font-semibold hover:underline"
                            >
                              تنفيذ الآن
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditSchedule(s)}
                              className="text-slate-600 hover:text-slate-900 font-medium"
                            >
                              تعديل
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSchedule(s.id)}
                          className="text-slate-400 hover:text-red-600"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
