import React, { useEffect, useRef, useState } from 'react';
import { Download, Save, Send } from 'lucide-react';
import { apiRequest } from '../api';
import {
  AspectRatio,
  CardDesign,
  CardTemplate,
  CATEGORY_LABELS,
  ContentItem
} from '../types';
import { renderIslamicCardToCanvas } from '../utils/cardCanvas';

interface CardDesignerViewProps {
  workspaceId: string;
  workspaceName: string;
  dedicationNote: string;
  token: string;
  items: ContentItem[];
  initialContentId?: string | null;
  onCardSavedForSchedule: (card: CardDesign) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TEMPLATE_OPTIONS: Array<{ id: CardTemplate; label: string }> = [
  { id: 'emerald_classic', label: 'الزمردي الكلاسيكي' },
  { id: 'royal_gold', label: 'الذهبي الملكي' },
  { id: 'night_serenity', label: 'سكينة الليل' },
  { id: 'minimal_parchment', label: 'الرقّ الهادئ' }
];

const RATIO_OPTIONS: Array<{ id: AspectRatio; label: string }> = [
  { id: '1:1', label: 'مربع 1080×1080 (1:1)' },
  { id: '4:5', label: 'منشور عمودي 1080×1350 (4:5)' },
  { id: '9:16', label: 'قصة 1080×1920 (9:16)' }
];

export const CardDesignerView: React.FC<CardDesignerViewProps> = ({
  workspaceId,
  workspaceName,
  dedicationNote,
  token,
  items,
  initialContentId,
  onCardSavedForSchedule,
  onNotify
}) => {
  const verifiedItems = items.filter((i) => i.verification_status === 'verified');
  const [selectedId, setSelectedId] = useState<string>(
    initialContentId || verifiedItems[0]?.id || ''
  );
  const [template, setTemplate] = useState<CardTemplate>('emerald_classic');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
  const [fontScale, setFontScale] = useState<number>(1);
  const [footerText, setFooterText] = useState<string>(`صدقة جارية — ${workspaceName}`);
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dataUrlRef = useRef<string>('');

  useEffect(() => {
    if (initialContentId) {
      setSelectedId(initialContentId);
    } else if (!selectedId && verifiedItems[0]) {
      setSelectedId(verifiedItems[0].id);
    }
  }, [initialContentId, verifiedItems.length]);

  useEffect(() => {
    setFooterText(
      dedicationNote && dedicationNote.length <= 65
        ? dedicationNote
        : `صدقة جارية — ${workspaceName}`
    );
  }, [workspaceName, dedicationNote]);

  const activeItem = verifiedItems.find((i) => i.id === selectedId) || verifiedItems[0];

  useEffect(() => {
    if (!canvasRef.current || !activeItem) return;
    dataUrlRef.current = renderIslamicCardToCanvas(canvasRef.current, {
      template,
      aspectRatio,
      categoryLabel: CATEGORY_LABELS[activeItem.category],
      title: activeItem.title,
      bodyText: activeItem.body_text,
      sourceReference: activeItem.source_reference,
      hadithGrade: activeItem.hadith_grade,
      footerText,
      fontSizeScale: fontScale
    });
  }, [activeItem, template, aspectRatio, footerText, fontScale]);

  function handleDownloadPng() {
    if (!canvasRef.current || !activeItem) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `athar-card-${activeItem.category}.png`;
    a.click();
    onNotify('تم تنزيل البطاقة الدعوية بصيغة PNG عالية الدقة');
  }

  async function handleSaveCard(sendToSchedule: boolean) {
    if (!activeItem || !canvasRef.current) return;
    setSaving(true);
    try {
      const rendered = canvasRef.current.toDataURL('image/png');
      const res = await apiRequest<{ card: CardDesign }>(
        `/api/v1/workspaces/${workspaceId}/cards`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            content_id: activeItem.id,
            template_name: template,
            aspect_ratio: aspectRatio,
            custom_footer: footerText,
            rendered_image_url: rendered
          })
        }
      );
      onNotify('تم حفظ تصميم البطاقة في مكتبة التصاميم');
      if (sendToSchedule) {
        onCardSavedForSchedule(res.card);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'تعذر حفظ البطاقة', true);
    } finally {
      setSaving(false);
    }
  }

  if (verifiedItems.length === 0) {
    return (
      <div className="bg-white border border-emerald-950/10 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-600">
          لا توجد نصوص موثقة حالياً لتصميم بطاقة دعوية. قم باعتماد نص من المدقق الشرعي أولاً.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Controls */}
      <section className="lg:col-span-5 bg-white border border-emerald-950/10 rounded-xl p-6 space-y-5">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">مصمم البطاقات الدعوية</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            يحول النصوص الموثقة إلى بطاقات إسلامية عالية الدقة جاهزة للنشر.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">اختر نصاً موثقاً من المكتبة</label>
            <select
              value={activeItem?.id || ''}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {verifiedItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {CATEGORY_LABELS[item.category]} — {item.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">القالب الإسلامي</label>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTemplate(opt.id)}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    template === opt.id
                      ? 'bg-[#14532d] text-white border-[#14532d]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">أبعاد البطاقة</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {RATIO_OPTIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">حجم الخط العربي</label>
              <span className="text-xs font-mono-nums text-slate-500">{Math.round(fontScale * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.25"
              step="0.05"
              value={fontScale}
              onChange={(e) => setFontScale(Number(e.target.value))}
              className="w-full accent-[#14532d]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">تذييل الصدقة الجارية</label>
            <input
              type="text"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="flex-1 px-3.5 py-2 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تنزيل PNG</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveCard(false)}
            className="flex-1 px-3.5 py-2 text-xs font-semibold bg-[#b45309] hover:bg-[#92400e] text-white rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ التصميم</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSaveCard(true)}
            className="w-full px-4 py-2.5 text-xs font-semibold bg-[#14532d] hover:bg-[#114525] text-white rounded-lg flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>حفظ وإرفاق في جدولة النشر</span>
          </button>
        </div>
      </section>

      {/* Canvas Preview */}
      <section className="lg:col-span-7 bg-white border border-emerald-950/10 rounded-xl p-6 flex flex-col items-center">
        <div className="w-full flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
          <span className="text-sm font-bold text-slate-900">معاينة فورية عالية الدقة</span>
          <span className="text-xs text-slate-500 font-mono-nums">{aspectRatio}</span>
        </div>
        <div className="w-full flex justify-center bg-[#f5f7f6] rounded-lg p-4">
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-[540px] w-auto h-auto rounded-lg shadow-sm"
          />
        </div>
      </section>
    </div>
  );
};
