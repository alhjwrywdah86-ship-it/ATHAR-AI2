import React, { useEffect, useState } from 'react';
import { ShieldCheck, Check, X, SearchCheck } from 'lucide-react';
import { apiRequest } from '../api';
import {
  CATEGORY_LABELS,
  ContentCategory,
  ContentItem,
  STATUS_LABELS,
  VerificationLog,
  VerificationStatus
} from '../types';

interface VerifierViewProps {
  workspaceId: string;
  token: string;
  items: ContentItem[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const VerifierView: React.FC<VerifierViewProps> = ({
  workspaceId,
  token,
  items,
  onRefresh,
  onNotify
}) => {
  const [logs, setLogs] = useState<VerificationLog[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Instant text check sandbox
  const [checkCat, setCheckCat] = useState<ContentCategory>('hadith');
  const [checkText, setCheckText] = useState('');
  const [checkRef, setCheckRef] = useState('');
  const [checkGrade, setCheckGrade] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{
    status: VerificationStatus;
    reasons: string[];
    notes: string;
    provider_used: string;
  } | null>(null);

  const pendingQueue = items.filter((i) => i.verification_status === 'needs_review');

  async function loadLogs() {
    try {
      const res = await apiRequest<{ logs: VerificationLog[] }>(
        `/api/v1/workspaces/${workspaceId}/verify/logs`,
        token
      );
      setLogs(res.logs);
    } catch {
      // ignore initial log failure
    }
  }

  useEffect(() => {
    loadLogs();
  }, [workspaceId]);

  async function handleDecision(contentId: string, status: 'verified' | 'rejected') {
    setBusyId(contentId);
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/verify/${contentId}/decision`, token, {
        method: 'POST',
        body: JSON.stringify({
          status,
          reviewer_notes: notesMap[contentId] || ''
        })
      });
      onNotify(status === 'verified' ? 'تم اعتماد النص للنشر الآلي' : 'تم رفض النص وحظره من النشر');
      await onRefresh();
      await loadLogs();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر تسجيل القرار', true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunCheck(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await apiRequest<{
        verification: {
          status: VerificationStatus;
          reasons: string[];
          notes: string;
          provider_used: string;
        };
      }>(`/api/v1/workspaces/${workspaceId}/verify/check`, token, {
        method: 'POST',
        body: JSON.stringify({
          category: checkCat,
          title: 'فحص فوري',
          body_text: checkText,
          source_reference: checkRef,
          hadith_grade: checkGrade
        })
      });
      setCheckResult(res.verification);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل الفحص الشرعي', true);
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Policy Banner + Live Checker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#14532d]">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="text-lg font-bold text-slate-900">سياسة صفر اختلاق (ATHAR VERIFY)</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            لا يُسمح للذكاء الاصطناعي بتأليف آيات أو أحاديث من الذاكرة مطلقاً. يمر كل نص بمسار ثلاثي الحالات:
          </p>
          <ul className="space-y-2.5 text-sm">
            <li className="pb-2 border-b border-slate-100">
              <span className="font-bold text-[#16A34A]">موثق (verified):</span>{' '}
              <span className="text-slate-600">نص مكتمل المرجع والدرجة ومصرح له بالنشر الآلي.</span>
            </li>
            <li className="pb-2 border-b border-slate-100">
              <span className="font-bold text-[#B45309]">يحتاج مراجعة (needs_review):</span>{' '}
              <span className="text-slate-600">ينقصه التخريج أو الدرجة أو يحتاج تثبّت المشرف.</span>
            </li>
            <li>
              <span className="font-bold text-[#DC2626]">غير معتمد (rejected):</span>{' '}
              <span className="text-slate-600">نص مكذوب أو مشوه؛ محظور نهائياً من النشر.</span>
            </li>
          </ul>
        </section>

        <section className="lg:col-span-7 bg-white border border-emerald-950/10 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            أداة الفحص الشرعي الفوري للنصوص
          </h3>
          <form onSubmit={handleRunCheck} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={checkCat}
                onChange={(e) => setCheckCat(e.target.value as ContentCategory)}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={checkRef}
                onChange={(e) => setCheckRef(e.target.value)}
                placeholder="المرجع (السورة والآية أو الكتاب والرقم)"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={checkGrade}
                onChange={(e) => setCheckGrade(e.target.value)}
                placeholder="الدرجة (صحيح / حسن / متفق عليه)"
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <textarea
              required
              rows={3}
              value={checkText}
              onChange={(e) => setCheckText(e.target.value)}
              placeholder="ألصق النص هنا لفحصه عبر قواعد التحقق والمدقق الذكي..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-naskh"
            />
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500">يستخدم مزود التحقق المعتمد على الخادم</span>
              <button
                type="submit"
                disabled={checking}
                className="px-4 py-2 text-xs font-semibold bg-[#14532d] text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <SearchCheck className="w-3.5 h-3.5" />
                <span>{checking ? 'جاري الفحص...' : 'فحص النص الآن'}</span>
              </button>
            </div>
          </form>

          {checkResult && (
            <div className="mt-4 pt-4 border-t border-slate-200 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-bold">
                  النتيجة:{' '}
                  <span
                    className={
                      checkResult.status === 'verified'
                        ? 'text-[#16A34A]'
                        : checkResult.status === 'needs_review'
                          ? 'text-[#B45309]'
                          : 'text-[#DC2626]'
                    }
                  >
                    {STATUS_LABELS[checkResult.status]}
                  </span>
                </span>
                <span className="text-xs text-slate-500 font-mono-nums">{checkResult.provider_used}</span>
              </div>
              <p className="text-xs text-slate-600">{checkResult.notes}</p>
              <ul className="text-xs text-slate-600 list-disc list-inside space-y-0.5">
                {checkResult.reasons.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* Human Review Queue */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">طابور المراجعة البشرية</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              العناصر المعلّقة التي تتطلب اعتمادك أو رفضك قبل دخولها محرك النشر ({pendingQueue.length}).
            </p>
          </div>
        </div>

        {pendingQueue.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            جميع العناصر في المكتبة قد تمت مراجعتها. لا توجد نصوص معلّقة حالياً.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingQueue.map((item) => (
              <div key={item.id} className="py-5 first:pt-2 last:pb-2 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      {CATEGORY_LABELS[item.category]} · {item.source_reference || 'بدون مرجع محدد'}
                    </p>
                    <h4 className="text-base font-bold text-slate-900 mt-0.5">{item.title}</h4>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDecision(item.id, 'verified')}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>اعتماد للنشر</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleDecision(item.id, 'rejected')}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>رفض وحظر</span>
                    </button>
                  </div>
                </div>

                <p className="text-base font-naskh text-slate-800 leading-relaxed">{item.body_text}</p>

                <input
                  type="text"
                  value={notesMap[item.id] || ''}
                  onChange={(e) => setNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  placeholder="ملاحظة المراجع (اختياري)..."
                  className="w-full max-w-lg px-3 py-1.5 text-xs bg-[#f5f7f6] border border-slate-200 rounded-lg"
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verification Audit Log */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
          سجل التدقيق الشرعي (Verification Logs)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-100">
                <th className="py-2 font-medium">العنوان</th>
                <th className="py-2 font-medium">المدقق</th>
                <th className="py-2 font-medium">الحكم</th>
                <th className="py-2 font-medium">الملاحظات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.slice(0, 12).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 font-medium text-slate-800">{log.content_title || 'محتوى'}</td>
                  <td className="py-2.5 text-slate-600">
                    {log.checked_by === 'human_reviewer' ? 'مراجع بشري' : 'مدقق أثر الآلي'}
                  </td>
                  <td className="py-2.5">
                    <span
                      className={`font-semibold ${
                        log.status === 'verified'
                          ? 'text-[#16A34A]'
                          : log.status === 'needs_review'
                            ? 'text-[#B45309]'
                            : 'text-[#DC2626]'
                      }`}
                    >
                      {STATUS_LABELS[log.status]}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-600 max-w-md truncate">{log.reviewer_notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
