import React, { useMemo, useState } from 'react';
import { Plus, Search, Upload, Trash2, Palette, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../api';
import {
  CATEGORY_LABELS,
  ContentCategory,
  ContentItem,
  STATUS_LABELS,
  VerificationStatus
} from '../types';

interface LibraryViewProps {
  workspaceId: string;
  token: string;
  items: ContentItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSendToCardDesigner: (item: ContentItem) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  workspaceId,
  token,
  items,
  loading,
  onRefresh,
  onSendToCardDesigner,
  onNotify
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | ContentCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);

  // Create form state
  const [category, setCategory] = useState<ContentCategory>('hadith');
  const [title, setTitle] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [sourceReference, setSourceReference] = useState('');
  const [hadithGrade, setHadithGrade] = useState('');
  const [tags, setTags] = useState('');
  const [saving, setSaving] = useState(false);

  // Bulk import state
  const [bulkRaw, setBulkRaw] = useState('');
  const [bulkCat, setBulkCat] = useState<ContentCategory>('athkar_dua');
  const [importing, setImporting] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (statusFilter !== 'all' && item.verification_status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body_text.toLowerCase().includes(q) ||
        item.source_reference.toLowerCase().includes(q) ||
        item.tags.toLowerCase().includes(q)
      );
    });
  }, [items, search, catFilter, statusFilter]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ item: ContentItem; verification: { status: VerificationStatus } }>(
        `/api/v1/workspaces/${workspaceId}/content`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            category,
            title,
            body_text: bodyText,
            source_reference: sourceReference,
            hadith_grade: hadithGrade,
            tags
          })
        }
      );
      setTitle('');
      setBodyText('');
      setSourceReference('');
      setHadithGrade('');
      setTags('');
      setShowCreate(false);
      onNotify(`تمت إضافة المحتوى وتدقيقه آلياً (${STATUS_LABELS[res.verification.status]})`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل حفظ المحتوى', true);
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    const raw = bulkRaw.trim();
    if (!raw) return;

    let parsedItems: Array<{
      category: ContentCategory;
      title: string;
      body_text: string;
      source_reference: string;
      hadith_grade: string;
    }> = [];

    if (raw.startsWith('[')) {
      try {
        const arr = JSON.parse(raw) as Array<Record<string, string>>;
        parsedItems = arr.map((r) => ({
          category: (r.category as ContentCategory) || bulkCat,
          title: r.title || (r.body_text || '').slice(0, 40),
          body_text: r.body_text || '',
          source_reference: r.source_reference || '',
          hadith_grade: r.hadith_grade || ''
        }));
      } catch {
        onNotify('صيغة JSON غير صالحة', true);
        return;
      }
    } else {
      // Support CSV-like `title | body_text | source_reference | hadith_grade` or simple lines
      parsedItems = raw
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length >= 5)
        .map((line) => {
          const parts = line.split('|').map((p) => p.trim());
          if (parts.length >= 2) {
            return {
              category: bulkCat,
              title: parts[0],
              body_text: parts[1],
              source_reference: parts[2] || '',
              hadith_grade: parts[3] || ''
            };
          }
          return {
            category: bulkCat,
            title: line.slice(0, 40),
            body_text: line,
            source_reference: '',
            hadith_grade: ''
          };
        });
    }

    if (parsedItems.length === 0) {
      onNotify('لم يتم العثور على سطور صالحة للاستيراد', true);
      return;
    }

    setImporting(true);
    try {
      const res = await apiRequest<{ imported_count: number }>(
        `/api/v1/workspaces/${workspaceId}/content/import`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({ items: parsedItems })
        }
      );
      setBulkRaw('');
      setShowImport(false);
      onNotify(`تم استيراد ${res.imported_count} مادة وتمريرها عبر المدقق الشرعي`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل الاستيراد الجماعي', true);
    } finally {
      setImporting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiRequest(`/api/v1/workspaces/${workspaceId}/content/${id}`, token, {
        method: 'DELETE'
      });
      onNotify('تم حذف المحتوى من المكتبة');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'فشل الحذف', true);
    }
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <section className="bg-white border border-emerald-950/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">مكتبة المحتوى الإيماني الموثقة</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              يدعم تتبع مرات النشر ومنع التكرار التلقائي للمواد الحديثة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowImport(!showImport);
                setShowCreate(false);
              }}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>استيراد جماعي</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreate(!showCreate);
                setShowImport(false);
              }}
              className="px-4 py-2 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة محتوى جديد</span>
            </button>
          </div>
        </div>

        {/* Search & Segmented Filters */}
        <div className="flex flex-col lg:flex-row gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالعنوان أو النص أو المرجع أو الوسوم..."
              className="w-full pr-9 pl-3 py-2 text-sm bg-[#f5f7f6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#14532d]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | ContentCategory)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#14532d]"
            >
              <option value="all">جميع التصنيفات</option>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'verified', 'needs_review', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'الكل' : STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Add Content Form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 pb-2 border-b border-slate-100">
            إضافة مادة جديدة (تمر تلقائياً عبر المدقق الشرعي ATHAR VERIFY)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">التصنيف</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ContentCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">العنوان</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: فضل الذكر والطمأنينة"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">المرجع / التخريج (مطلوب للآيات والأحاديث)</label>
              <input
                type="text"
                value={sourceReference}
                onChange={(e) => setSourceReference(e.target.value)}
                placeholder="مثال: سورة البقرة - الآية 286 أو صحيح مسلم - 1631"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">النص الكامل</label>
            <textarea
              required
              rows={3}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="اكتب الآية الكريمة أو الحديث الشريف أو الذكر بدقة..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-naskh leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">درجة الحديث (إن وجد)</label>
              <input
                type="text"
                value={hadithGrade}
                onChange={(e) => setHadithGrade(e.target.value)}
                placeholder="مثال: صحيح / حسن / متفق عليه"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">الوسوم (مفصولة بفاصلة)</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="الصدقة,الاستغفار,الصباح"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#14532d] rounded-lg"
            >
              {saving ? 'جاري الفحص والحفظ...' : 'حفظ وفحص شرعي'}
            </button>
          </div>
        </form>
      )}

      {/* Bulk Import Form */}
      {showImport && (
        <form onSubmit={handleBulkImport} className="bg-white border border-emerald-950/10 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">استيراد جماعي (JSON أو سطور مفصولة بـ | )</h3>
            <select
              value={bulkCat}
              onChange={(e) => setBulkCat(e.target.value as ContentCategory)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-slate-500">
            أدخل كل عنصر في سطر بالصيغة: <span className="font-mono-nums">العنوان | النص | المرجع | الدرجة</span> أو الصق مصفوفة JSON مباشرة.
          </p>
          <textarea
            rows={5}
            required
            value={bulkRaw}
            onChange={(e) => setBulkRaw(e.target.value)}
            placeholder="فضل التسبيح | سبحان الله وبحمده سبحان الله العظيم | صحيح البخاري - 7563 | متفق عليه"
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={importing}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#14532d] rounded-lg"
            >
              {importing ? 'جاري الاستيراد والفحص...' : 'استيراد وتدقيق'}
            </button>
          </div>
        </form>
      )}

      {/* Library List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-emerald-950/10 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-emerald-950/10 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600">لا توجد عناصر مطابقة للبحث أو التصفية الحالية.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCatFilter('all');
              setStatusFilter('all');
            }}
            className="mt-3 px-4 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
          >
            إعادة ضبط المرشحات
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const statusColor =
              item.verification_status === 'verified'
                ? 'text-[#16A34A]'
                : item.verification_status === 'needs_review'
                  ? 'text-[#B45309]'
                  : 'text-[#DC2626]';

            return (
              <article
                key={item.id}
                className="bg-white border border-emerald-950/10 rounded-xl p-5 flex flex-col gap-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">{CATEGORY_LABELS[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold inline-flex items-center gap-1 ${statusColor}`}>
                        {item.verification_status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {STATUS_LABELS[item.verification_status]}
                      </span>
                      {item.source_reference && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.source_reference}</span>
                        </>
                      )}
                      {item.hadith_grade && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.hadith_grade}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-slate-900">{item.title}</h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSendToCardDesigner(item)}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>تصميم بطاقة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors shrink-0"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="text-base text-slate-800 font-naskh leading-loose">{item.body_text}</p>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <span>عدد مرات النشر: {item.publish_count}</span>
                  <span>{item.tags ? `الوسوم: ${item.tags}` : 'بدون وسوم'}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
