import React, { useState } from 'react';
import {
  BookOpen,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  SlidersHorizontal,
  ArrowLeft
} from 'lucide-react';

interface GuideViewProps {
  onNavigateTab?: (tab: 'dashboard' | 'scheduler' | 'analytics') => void;
}

interface LicenseConfig {
  provider_name: string;
  phone: string;
  email: string;
  order_url: string;
  license_note: string;
}

const LICENSE_STORAGE_KEY = 'athar_guide_license_config';

const DEFAULT_LICENSE: LicenseConfig = {
  provider_name: 'وضاح أحمد حسن الزليل',
  phone: '00967717763050',
  email: '',
  order_url: 'https://wa.me/967717763050',
  license_note:
    'للحصول على نسخة كاملة من نظام ATHAR AI | أثر أو طلب ترخيص تشغيل تجاري لعملائك مع الدعم الفني، يمكنك التقديم عبر الرابط أو بيانات التواصل التالية.'
};

function loadLicenseConfig(): LicenseConfig {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return DEFAULT_LICENSE;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_LICENSE, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return DEFAULT_LICENSE;
  }
}

function safeExternalUrl(raw: string): string {
  const clean = (raw || '').trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(clean)) return clean;
  return 'https://wa.me/967717763050';
}

export const GuideView: React.FC<GuideViewProps> = ({ onNavigateTab }) => {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({
    sec1: true,
    sec2: true,
    sec3: false,
    sec4: false,
    sec5: false
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [licenseCfg, setLicenseCfg] = useState<LicenseConfig>(() => loadLicenseConfig());
  const [editingLicense, setEditingLicense] = useState(false);
  const [draftLic, setDraftLic] = useState<LicenseConfig>(() => loadLicenseConfig());

  async function handleCopy(key: string, value: string) {
    const clean = (value || '').trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Fallback ignored if browser blocks clipboard in non-HTTPS preview
    }
  }

  function toggleSection(id: string) {
    setOpenMap((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function setAllSections(open: boolean) {
    setOpenMap({ sec1: open, sec2: open, sec3: open, sec4: open, sec5: open });
  }

  function jumpToSection(id: string) {
    setOpenMap((prev) => ({ ...prev, [id]: true }));
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  function handleSaveLicense(e: React.FormEvent) {
    e.preventDefault();
    const cleaned: LicenseConfig = {
      provider_name: draftLic.provider_name.trim() || DEFAULT_LICENSE.provider_name,
      phone: draftLic.phone.trim() || DEFAULT_LICENSE.phone,
      email: draftLic.email.trim().toLowerCase(),
      order_url: draftLic.order_url.trim() || DEFAULT_LICENSE.order_url,
      license_note: draftLic.license_note.trim() || DEFAULT_LICENSE.license_note
    };
    localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(cleaned));
    setLicenseCfg(cleaned);
    setDraftLic(cleaned);
    setEditingLicense(false);
  }

  function handleResetLicense() {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
    setLicenseCfg(DEFAULT_LICENSE);
    setDraftLic(DEFAULT_LICENSE);
  }

  const CopyChip: React.FC<{ id: string; label: string; value: string; ltr?: boolean }> = ({
    id,
    label,
    value,
    ltr
  }) => (
    <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#f8faf9] border border-emerald-950/10">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-slate-500">{label}</div>
        <code
          dir={ltr ? 'ltr' : 'rtl'}
          className={`block text-xs font-bold text-slate-800 break-all ${ltr ? 'text-left font-mono-nums' : ''}`}
        >
          {value}
        </code>
      </div>
      <button
        type="button"
        onClick={() => handleCopy(id, value)}
        className="px-2.5 py-1.5 text-xs font-semibold rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center gap-1 shrink-0"
      >
        {copiedKey === id ? <Check className="w-3.5 h-3.5 text-[#16a34a]" /> : <Copy className="w-3.5 h-3.5" />}
        <span>{copiedKey === id ? 'تم النسخ' : 'نسخ'}</span>
      </button>
    </div>
  );

  const SectionCard: React.FC<{
    id: string;
    num: string;
    title: string;
    subtitle: string;
    children: React.ReactNode;
  }> = ({ id, num, title, subtitle, children }) => {
    const isOpen = Boolean(openMap[id]);
    return (
      <section id={id} className="bg-white border border-emerald-950/15 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection(id)}
          aria-expanded={isOpen}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[#14532d] text-white text-xs font-extrabold flex items-center justify-center shrink-0 font-mono-nums">
              {num}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">{title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-emerald-50 text-[#14532d] text-xs font-bold flex items-center gap-1 shrink-0">
            <span>{isOpen ? 'طي' : 'عرض'}</span>
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </span>
        </button>
        {isOpen && <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-4">{children}</div>}
      </section>
    );
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header & Quick Jump */}
      <section className="bg-white border border-emerald-950/15 border-r-4 border-r-[#14532d] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#14532d]">
              <BookOpen className="w-5 h-5" />
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                دليل التشغيل الشامل للعملاء — منصة أثر (ATHAR AI)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              دليل عملي خطوة بخطوة لتجهيز صفحة فيسبوك، استخراج وتمديد الرمز، تخصيص مساحة الصدقة الجارية، وتشغيل النشر الآلي اليومي.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAllSections(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              فتح الكل
            </button>
            <button
              type="button"
              onClick={() => setAllSections(false)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              طي الكل
            </button>
          </div>
        </div>

        <nav aria-label="التنقل السريع في الدليل" className="flex flex-wrap gap-2">
          {[
            ['sec1', '1. الاستلام والبدء وطلب نسخة'],
            ['sec2', '2. تجهيز صفحة فيسبوك'],
            ['sec3', '3. استخراج وتمديد الرمز'],
            ['sec4', '4. إدخال البيانات وحفظها'],
            ['sec5', '5. اختبار وتشغيل النشر الآلي']
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => jumpToSection(id)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-950/15 bg-[#f8faf9] text-[#14532d] hover:bg-emerald-50"
            >
              {label}
            </button>
          ))}
        </nav>
      </section>

      {/* 01 */}
      <SectionCard
        id="sec1"
        num="01"
        title="الحصول على نسخة النظام والبدء بعد الاستلام"
        subtitle="خطوات الدخول إلى المنصة، ربط الخادم السحابي، وطلب نسخة أو ترخيص جديد"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 leading-relaxed">
          <li>
            <strong className="text-[#14532d]">استلام النسخة والوصول للمنصة:</strong> افتح رابط الواجهة المستضافة وتأكد من رابط الخادم السحابي في القائمة الجانبية واضغط «حفظ الاتصال».
          </li>
          <li>
            <strong className="text-[#14532d]">تسجيل الدخول أو إنشاء حساب جديد:</strong> اضغط «تسجيل الدخول» وأدخل بريدك وكلمة المرور أو أنشئ حساباً جديداً لتفعيل مساحتك المستقلة في قاعدة البيانات السحابية.
          </li>
          <li>
            <strong className="text-[#14532d]">التأكد من الاتصال السحابي:</strong> تحوّل الحالة إلى «متصل بالخادم السحابي» يضمن حفظ كل الإعدادات والصفحات والمواعيد بشكل دائم.
          </li>
        </ol>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <CopyChip id="api_url" label="رابط الخادم السحابي (API URL)" value="https://athar-ai-2a4q.onrender.com" ltr />
          <CopyChip id="app_url" label="رابط الواجهة الحالي" value={window.location.origin} ltr />
        </div>

        {/* Order / License Box */}
        <div className="p-4 rounded-xl border border-emerald-950/20 bg-gradient-to-br from-emerald-50/70 to-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[#14532d]">الحصول على نسخة من النظام أو طلب ترخيص تشغيل</h4>
            <button
              type="button"
              onClick={() => setEditingLicense((v) => !v)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>تخصيص بيانات الطلب</span>
            </button>
          </div>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{licenseCfg.license_note}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <CopyChip id="lic_prov" label="الجهة / المطوّر المعتمد" value={licenseCfg.provider_name} />
            <CopyChip id="lic_phone" label="رقم التواصل / واتساب" value={licenseCfg.phone} ltr />
            {licenseCfg.email && <CopyChip id="lic_email" label="البريد الإلكتروني" value={licenseCfg.email} ltr />}
            <CopyChip id="lic_url" label="رابط الطلب / الترخيص" value={licenseCfg.order_url} ltr />
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={safeExternalUrl(licenseCfg.order_url)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#14532d] hover:bg-[#114525] text-white inline-flex items-center gap-1.5"
            >
              <span>طلب نسخة أو ترخيص جديد الآن</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href={`tel:${licenseCfg.phone.replace(/[^\d+]/g, '')}`}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#b45309] hover:bg-[#92400e] text-white inline-flex items-center gap-1.5"
            >
              <span dir="ltr">اتصال: {licenseCfg.phone}</span>
            </a>
          </div>

          {editingLicense && (
            <form onSubmit={handleSaveLicense} className="pt-3 border-t border-emerald-950/15 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={draftLic.provider_name}
                  onChange={(e) => setDraftLic({ ...draftLic, provider_name: e.target.value })}
                  placeholder="اسم المزود / المطور"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={draftLic.phone}
                  onChange={(e) => setDraftLic({ ...draftLic, phone: e.target.value })}
                  placeholder="00967717763050"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-left font-mono-nums"
                />
                <input
                  type="url"
                  dir="ltr"
                  value={draftLic.order_url}
                  onChange={(e) => setDraftLic({ ...draftLic, order_url: e.target.value })}
                  placeholder="https://wa.me/967717763050"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-left"
                />
                <input
                  type="email"
                  dir="ltr"
                  value={draftLic.email}
                  onChange={(e) => setDraftLic({ ...draftLic, email: e.target.value })}
                  placeholder="sales@example.com"
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-left"
                />
              </div>
              <textarea
                rows={2}
                value={draftLic.license_note}
                onChange={(e) => setDraftLic({ ...draftLic, license_note: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#14532d] text-white">
                  حفظ بيانات الطلب
                </button>
                <button
                  type="button"
                  onClick={handleResetLicense}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700"
                >
                  استعادة الافتراضي
                </button>
              </div>
            </form>
          )}
        </div>
      </SectionCard>

      {/* 02 */}
      <SectionCard
        id="sec2"
        num="02"
        title="إنشاء صفحة عامة على فيسبوك وتجهيزها وربطها بصفحة «أثر طيب - لا ينقطع»"
        subtitle="إنشاء الصفحة العامة، تجهيز الصور والبيانات، وضبط صلاحيات النشر الآلي"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 leading-relaxed">
          <li>
            <strong className="text-[#14532d]">إنشاء صفحة عامة جديدة:</strong> من حسابك الشخصي في فيسبوك افتح «الصفحات (Pages)» &larr; «إنشاء صفحة جديدة»، وحدد اسم الصفحة والفئة (مثل منظمة دينية أو عمل خيري/مجتمع).
          </li>
          <li>
            <strong className="text-[#14532d]">تجهيز صور الملف والغلاف:</strong> أضف صورة ملف شخصية مربعة (1:1 بأبعاد 512×512 بكسل) وغلافاً أفقياً (820×312 بكسل) بالهوية الخضراء والبيضاء.
          </li>
          <li>
            <strong className="text-[#14532d]">الربط بصفحة «أثر طيب - لا ينقطع» أو صفحتك الخاصة:</strong> يُعتمد المعرّف المرجعي <span className="font-mono-nums font-bold">1451526404715614</span> عند العمل على صفحة «أثر طيب - لا ينقطع»، أو أدخل معرّف الصفحة الرقمي الخاص بصفحتك الجديدة.
          </li>
          <li>
            <strong className="text-[#14532d]">التحقق من الصلاحيات:</strong> تأكد أن الصفحة منشورة (Published) وأن حسابك يمتلك صلاحية «التحكم الكامل (Full Control)» في Page Access للسماح بالنشر التلقائي.
          </li>
        </ol>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <CopyChip id="pilot_pid" label="المعرّف المرجعي لصفحة «أثر طيب - لا ينقطع»" value="1451526404715614" ltr />
          <CopyChip id="pilot_pname" label="اسم الصفحة المرجعي" value="أثر طيب - لا ينقطع" />
        </div>
      </SectionCard>

      {/* 03 */}
      <SectionCard
        id="sec3"
        num="03"
        title="استخراج وتمديد معرّف الصفحة (Page ID) والرمز الممدد (Extended Page Access Token)"
        subtitle="استخراج المعرّف الصحيح وتوليد رمز وصول دائم غير منتهي الصلاحية"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 leading-relaxed">
          <li>
            <strong className="text-[#14532d]">استخراج Page ID بدقة:</strong> افتح صفحة فيسبوك &larr; «حول (About)» &larr; «شفافية الصفحة (Page Transparency)» وانسخ المعرّف الرقمي بدون مسافات.
          </li>
          <li>
            <strong className="text-[#14532d]">توليد الرمز الأولي:</strong> من <span className="font-mono-nums">developers.facebook.com</span> أنشئ تطبيق Business، وافتح Graph API Explorer وأضف الصلاحيات: <span className="font-mono-nums">pages_manage_posts</span> و <span className="font-mono-nums">pages_read_engagement</span> و <span className="font-mono-nums">pages_show_list</span>.
          </li>
          <li>
            <strong className="text-[#14532d]">تمديد الرمز:</strong> افتح Access Token Debugger واضغط «Extend Access Token» للحصول على User Token ممدد (60 يوماً).
          </li>
          <li>
            <strong className="text-[#14532d]">استخراج رمز الصفحة الدائم:</strong> في Graph API Explorer الصق الرمز الممدد ونفّذ <span className="font-mono-nums">me/accounts?fields=id,name,access_token</span> ثم انسخ قيمة <span className="font-mono-nums">access_token</span> التي تبدأ بـ <span className="font-mono-nums">EAA...</span>.
          </li>
        </ol>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <CopyChip id="meta_exp" label="Graph API Explorer" value="https://developers.facebook.com/tools/explorer/" ltr />
          <CopyChip id="meta_dbg" label="Access Token Debugger" value="https://developers.facebook.com/tools/debug/accesstoken/" ltr />
          <CopyChip id="meta_perms" label="الصلاحيات المطلوبة" value="pages_manage_posts,pages_read_engagement,pages_show_list" ltr />
          <CopyChip id="meta_query" label="استعلام استخراج الرمز الدائم" value="me/accounts?fields=id,name,access_token" ltr />
        </div>
      </SectionCard>

      {/* 04 */}
      <SectionCard
        id="sec4"
        num="04"
        title="إدخال البيانات في النظام وحفظها وتأكيد ثبات الربط"
        subtitle="تخصيص بيانات الفقيد والبريد الإلكتروني وحفظ الصفحة في قاعدة البيانات"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 leading-relaxed">
          <li>
            <strong className="text-[#14532d]">تخصيص المساحة والفقيد:</strong> من تبويب «لوحة التحكم» أدخل اسم المساحة، واسم الفقيد / المهدى إليه، وعبارة الإهداء (أو اضغط «توليد صيغة دعاء جاهزة»)، والبريد الإلكتروني، والمنطقة الزمنية (<span className="font-mono-nums">Asia/Aden</span>)، والحد اليومي ثم اضغط «حفظ بيانات المساحة والإعدادات».
          </li>
          <li>
            <strong className="text-[#14532d]">ربط الصفحة في «الصفحات والجدولة»:</strong> أدخل معرّف الصفحة الرقمي والرمز الممدد (<span className="font-mono-nums">EAA...</span>) واضغط «ربط وحفظ الصفحة».
          </li>
          <li>
            <strong className="text-[#14532d]">التأكد من ثبات البيانات:</strong> ستظهر عبارة «مرتبط حقيقي · جاهز للنشر» وتختفي أي إشارة لوضع المحاكاة (MOCK) أو انتظار الرمز.
          </li>
        </ol>
        {onNavigateTab && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('dashboard')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#14532d] text-white inline-flex items-center gap-1.5"
            >
              <span>الانتقال إلى لوحة التحكم</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('scheduler')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-100 text-slate-800 inline-flex items-center gap-1.5"
            >
              <span>الانتقال إلى الصفحات والجدولة</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </SectionCard>

      {/* 05 */}
      <SectionCard
        id="sec5"
        num="05"
        title="اختبار النشر وتشغيل النشر الآلي اليومي"
        subtitle="إرسال منشور تجريبي مباشر، تفعيل المحرك، جدولة المهام، ومراجعة السجلات"
      >
        <ol className="list-decimal list-inside space-y-2 text-sm text-slate-700 leading-relaxed">
          <li>
            <strong className="text-[#14532d]">اختبار منشور تجريبي مباشر:</strong> في تبويب «الصفحات والجدولة» اختر الصفحة واضغط «اختبار منشور تجريبي مباشر»، وتأكد من نجاح الاستجابة وظهور معرّف المنشور (<span className="font-mono-nums">post_id</span>) ووصوله لصفحة فيسبوك.
          </li>
          <li>
            <strong className="text-[#14532d]">تشغيل محرك النشر الآلي:</strong> تأكد من أن حالة المحرك هي «يعمل بانتظام» في لوحة التحكم أو شريط المحرك.
          </li>
          <li>
            <strong className="text-[#14532d]">ضبط طابور النشر الآلي:</strong> أنشئ أو راجع قواعد الجدولة (نصوص موثقة فقط، ونمط التكرار مثل <span className="font-mono-nums">daily</span> أو أذكار الصباح/المساء) ثم اضغط «فحص وتشغيل المستحقات الآن» أو «تنفيذ الآن».
          </li>
          <li>
            <strong className="text-[#14532d]">مراقبة النشر في السجلات:</strong> تحقّق من تحوّل حالة المهمة إلى «منشور» وظهورها في تبويب «التحليلات والسجلات».
          </li>
        </ol>
        {onNavigateTab && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('scheduler')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#14532d] text-white inline-flex items-center gap-1.5"
            >
              <span>فتح الصفحات والجدولة</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('analytics')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-100 text-slate-800 inline-flex items-center gap-1.5"
            >
              <span>مراجعة التحليلات والسجلات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
