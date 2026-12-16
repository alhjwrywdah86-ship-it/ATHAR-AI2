import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest, downloadCsvWithAuth } from '../api';
import {
  CATEGORY_LABELS,
  ContentCategory,
  PublishLog,
  STATUS_LABELS,
  VerificationStatus
} from '../types';

interface AnalyticsViewProps {
  workspaceId: string;
  token: string;
  onNotify: (msg: string, isError?: boolean) => void;
}

interface AnalyticsPayload {
  logs: PublishLog[];
  by_category: Array<{ category: ContentCategory; total: number; total_publishes: number }>;
  by_verification: Array<{ verification_status: VerificationStatus; count: number }>;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  workspaceId,
  token,
  onNotify
}) => {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<AnalyticsPayload>(`/api/v1/workspaces/${workspaceId}/analytics`, token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) onNotify(err instanceof Error ? err.message : 'تعذر تحميل التحليلات', true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspaceId, token]);

  async function handleExportCsv() {
    try {
      await downloadCsvWithAuth(
        `/api/v1/workspaces/${workspaceId}/analytics/export.csv`,
        token,
        'athar-publish-report.csv'
      );
      onNotify('تم تصدير تقرير النشر بصيغة CSV');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل تصدير التقرير', true);
    }
  }

  if (loading && !data) {
    return <div className="h-64 bg-white border border-emerald-950/10 rounded-xl animate-pulse" />;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            توزيع المحتوى والنشر حسب التصنيف
          </h3>
          <div className="mt-4 space-y-3">
            {data.by_category.map((row) => (
              <div
                key={row.category}
                className="flex items-center justify-between py-2 border-b border-slate-100 last:border-b-0 text-sm"
              >
                <span className="font-medium text-slate-800">
                  {CATEGORY_LABELS[row.category] || row.category}
                </span>
                <span className="text-xs text-slate-500 tabular-nums font-mono-nums">
                  المواد: <strong className="text-slate-900">{row.total}</strong> · مرات النشر:{' '}
                  <strong className="text-[#14532d]">{row.total_publishes || 0}</strong>
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
            حالة التدقيق الشرعي في المكتبة
          </h3>
          <div className="mt-4 space-y-3">
            {data.by_verification.map((row) => (
              <div
                key={row.verification_status}
                className="flex items-center justify-between py-2 border-b border-slate-100 last:border-b-0 text-sm"
              >
                <span
                  className={`font-semibold ${
                    row.verification_status === 'verified'
                      ? 'text-[#16A34A]'
                      : row.verification_status === 'needs_review'
                        ? 'text-[#B45309]'
                        : 'text-[#DC2626]'
                  }`}
                >
                  {STATUS_LABELS[row.verification_status]}
                </span>
                <span className="text-base font-bold text-slate-900 tabular-nums font-mono-nums">
                  {row.count}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Full Publish Audit Logs */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">سجل عمليات النشر التفصيلي</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              توثيق غير قابل للتعديل لكل محاولة نشر ناجحة أو متعثرة عبر المنصات.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير CSV</span>
          </button>
        </div>

        {data.logs.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">لا توجد سجلات نشر مسجلة بعد.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-100">
                  <th className="py-2 font-medium">التاريخ والوقت</th>
                  <th className="py-2 font-medium">المحتوى</th>
                  <th className="py-2 font-medium">الصفحة</th>
                  <th className="py-2 font-medium">الحالة</th>
                  <th className="py-2 font-medium">معرف المنشور / الخطأ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="py-2.5 text-slate-600 tabular-nums">
                      {new Intl.DateTimeFormat('ar-EG', {
                        dateStyle: 'medium',
                        timeStyle: 'short'
                      }).format(new Date(log.published_at))}
                    </td>
                    <td className="py-2.5 font-medium text-slate-900">{log.content_title || 'محتوى آلي'}</td>
                    <td className="py-2.5 text-slate-600">{log.page_name || '—'}</td>
                    <td className="py-2.5">
                      <span
                        className={`font-semibold ${
                          log.status === 'success' ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {log.status === 'success' ? 'ناجح' : 'فشل'}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-500 font-mono-nums">
                      {log.platform_post_id || log.error_message || '—'}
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
