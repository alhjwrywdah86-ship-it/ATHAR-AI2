(function (global) {
  function buildGuideView(helpers) {
    const { el, showToast, switchTab } = helpers;
    const apiBase = global.AtharApi.getApiBase() || 'https://YOUR-BACKEND-DOMAIN';

    const wrap = el('div', 'guide-wrap');

    // Hero Card
    const hero = el('section', 'card guide-hero form-stack');
    const head = el('div', 'guide-hero-head');
    const titleBox = el('div', 'form-stack');
    titleBox.style.gap = '4px';
    titleBox.appendChild(el('h2', '', 'دليل الاستخدام الشامل — ATHAR AI2 | منصة — أثر'));
    titleBox.appendChild(
      el(
        'p',
        'meta-text',
        'دليل عملي كامل يبدأ من تجهيز الحسابات والاستضافة والبيئة، مروراً بتخصيص لوحة التحكم وربط صفحة فيسبوك وتمديد التوكن، وصولاً إلى الجدولة والتشغيل التلقائي على مدار الساعة وحل الأعطال.'
      )
    );

    const actions = el('div', 'btn-row');
    const openAllBtn = el('button', 'btn btn-secondary btn-sm', 'فتح كل الخطوات');
    openAllBtn.type = 'button';
    const closeAllBtn = el('button', 'btn btn-secondary btn-sm', 'طي الكل');
    closeAllBtn.type = 'button';
    actions.append(openAllBtn, closeAllBtn);
    head.append(titleBox, actions);
    hero.appendChild(head);

    const toc = el('div', 'guide-toc');
    const sectionsMeta = [
      ['g-step-1', '1. المتطلبات والحسابات'],
      ['g-step-2', '2. البيئة وإطلاق النظام'],
      ['g-step-3', '3. تخصيص لوحة التحكم'],
      ['g-step-4', '4. صفحة فيسبوك والتوكن'],
      ['g-step-5', '5. الربط والنشر الفوري'],
      ['g-step-6', '6. المكتبة والجدولة اليومية'],
      ['g-step-7', '7. التشغيل 24/7 عبر الكرون'],
      ['g-step-8', '8. الأسئلة وحل الأعطال']
    ];
    toc.appendChild(el('span', 'field-label', 'الانتقال السريع:'));
    hero.appendChild(toc);
    wrap.appendChild(hero);

    function createCopyChip(label, value, isLtr) {
      const row = el('div', 'guide-copy-row');
      const meta = el('div', 'guide-copy-meta');
      meta.appendChild(el('span', 'guide-copy-label', label));
      const code = el('code', 'guide-code-val mono' + (isLtr ? ' ltr' : ''), value);
      meta.appendChild(code);

      const copyBtn = el('button', 'btn btn-secondary btn-sm', 'نسخ');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(value);
          showToast('تم نسخ: ' + label);
        } catch {
          showToast('انسخ النص يدوياً: ' + value);
        }
      });
      row.append(meta, copyBtn);
      return row;
    }

    const sectionSetters = [];
    const openers = {};

    function createSection(id, num, title, subtitle, defaultOpen, builder) {
      const sec = el('article', 'guide-section');
      sec.id = id;

      const toggle = el('button', 'guide-section-toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', defaultOpen ? 'true' : 'false');

      const left = el('div', 'guide-section-title-wrap');
      left.appendChild(el('span', 'guide-step-badge', num));
      const titles = el('div', '');
      titles.appendChild(el('h3', 'guide-section-title', title));
      titles.appendChild(el('p', 'guide-section-sub', subtitle));
      left.appendChild(titles);

      const chev = el('span', 'guide-chevron', defaultOpen ? 'طي' : 'عرض');
      toggle.append(left, chev);

      const body = el('div', 'guide-section-body' + (defaultOpen ? '' : ' hidden'));
      builder(body);

      function setOpen(open) {
        body.classList.toggle('hidden', !open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        chev.textContent = open ? 'طي' : 'عرض';
      }

      toggle.addEventListener('click', () => {
        setOpen(body.classList.contains('hidden'));
      });

      sectionSetters.push(setOpen);
      openers[id] = setOpen;
      sec.append(toggle, body);
      wrap.appendChild(sec);
      return setOpen;
    }

    // 1. المتطلبات والحسابات
    createSection(
      'g-step-1',
      '01',
      'تجهيز المتطلبات والحسابات الأساسية',
      'GitHub · قاعدة بيانات PostgreSQL · استضافة الخادم والواجهة · cron-job.org',
      true,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'حساب GitHub: لرفع مستودع نسختك المستقلة (ATHAR-AI2) وربطه بالاستضافة.',
          'قاعدة بيانات PostgreSQL: عبر Render PostgreSQL أو Neon أو Supabase لحفظ المستخدمين والمساحات والجدولة بشكل دائم.',
          'استضافة الخادم الخلفي (Backend): مثل Render أو Railway أو Fly.io لتشغيل مجلد backend (FastAPI).',
          'استضافة الواجهة الأمامية (Frontend): مثل GitHub Pages أو Cloudflare Pages أو Netlify أو Vercel لنشر مجلد frontend.',
          'حساب مجاني في cron-job.org: لتنفيذ المهام المجدولة بانتظام وإبقاء الخادم يقظاً على مدار الساعة.',
          'صفحة فيسبوك عامة وحساب مطوّر على Meta (developers.facebook.com) لإصدار رمز الوصول الدائم.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));
        body.appendChild(list);
      }
    );

    // 2. ضبط متغيرات البيئة وإطلاق الخادم والواجهة
    createSection(
      'g-step-2',
      '02',
      'ضبط متغيرات البيئة من .env.example وإطلاق الخادم والواجهة',
      'تهيئة قاعدة البيانات ومفاتيح التشفير و CORS وفحص جاهزية الخادم',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'انسخ backend/.env.example إلى backend/.env محلياً، أو أضف المتغيرات في لوحة استضافة الخادم السحابي:',
          'DATABASE_URL: رابط قاعدة بيانات PostgreSQL (أو sqlite:///./athar_ai2_local.db للتجربة المحلية).',
          'JWT_SECRET_KEY و TOKEN_ENCRYPTION_KEY: ضع عبارتين سريتين قويتين وفريدتين (لا تغيّر TOKEN_ENCRYPTION_KEY بعد ربط الصفحات).',
          'CORS_ORIGINS: ضع رابط الواجهة الأمامية المستضافة بدقة (مثال: https://your-site.github.io بدون شرطة مائلة في النهاية).',
          'CRON_SECRET_KEY: ضع مفتاحاً سرياً قصيراً لحماية مسار الكرون /api/v1/cron/tick.',
          'أمر التثبيت: pip install -r backend/requirements.txt — وأمر التشغيل: uvicorn app.main:app --host 0.0.0.0 --port $PORT.',
          'تحقق من عمل الخادم بفتح المسار /api/v1/health والتأكد من عودة {"status":"ok","database":"connected"}.',
          'في الواجهة الأمامية: أدخل رابط الخادم في خانة «رابط الخادم (API URL)» بالشريط الجانبي واضغط «حفظ الاتصال وفحص الخادم»، ثم أنشئ حساب المشرف الأول.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));

        const grid = el('div', 'guide-copy-grid');
        grid.append(
          createCopyChip('مسار فحص الخادم', apiBase + '/api/v1/health', true),
          createCopyChip('أمر تشغيل الخادم', 'uvicorn app.main:app --host 0.0.0.0 --port 8000', true)
        );
        body.append(list, grid);
      }
    );

    // 3. تخصيص لوحة التحكم
    createSection(
      'g-step-3',
      '03',
      'تخصيص «لوحة التحكم» حسب مشروعك (White-Label)',
      'اسم المساحة · خيار إخفاء/إظهار الفقيد · الترحيب · البريد · الحد اليومي · رابط النسخة',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'من تبويب «لوحة التحكم» افتح قسم «تخصيص بيانات المساحة والإعدادات».',
          'عدّل اسم المساحة/المنصة بما يناسب هويتك (مثلاً: مساحة الصدقة الجارية أو اسم صفحتك الدعوية).',
          'حقل الفقيد / المُهدى إليه الأجر: يمكنك تفعيله لصفحات الصدقة الجارية أو إلغاء تحديد خيار «إظهار حقل الفقيد» لإخفائه تماماً في المنصات الدعوية العامة.',
          'اكتب عبارة الترحيب أو الإهداء الرئيسية أو استخدم زر «توليد صيغة جاهزة».',
          'حدّد البريد الإلكتروني للتواصل، والحد اليومي الأقصى للنشر الآلي، ورابط زر «احصل على نسختك الخاصة» (أو اتركه فارغاً لإخفاء الزر).',
          'اضغط «حفظ بيانات المساحة والإعدادات» لتُحفظ في قاعدة البيانات السحابية وتنعكس فوراً في الواجهة والتذييل.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));
        const goDash = el('button', 'btn btn-primary btn-sm', 'الانتقال إلى لوحة التحكم');
        goDash.type = 'button';
        goDash.addEventListener('click', () => switchTab('dashboard'));
        body.append(list, goDash);
      }
    );

    // 4. صفحة فيسبوك والتوكن
    createSection(
      'g-step-4',
      '04',
      'إنشاء صفحة فيسبوك واستخراج Page ID والرمز الممدد',
      'الحصول على رمز وصول دائم لا ينتهي صلاحيته لضمان استمرار النشر الآلي',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'أنشئ صفحة عامة على فيسبوك وتأكد أنها منشورة (Published) وأن حسابك يمتلك صلاحية التحكم الكامل (Full Control).',
          'استخرج معرّف الصفحة الرقمي (Page ID) من: الصفحة ← حول (About) ← شفافية الصفحة (Page Transparency) بدون أي مسافات.',
          'من developers.facebook.com أنشئ تطبيق Business، ثم افتح Graph API Explorer واختر Get User Access Token مع الصلاحيات: pages_manage_posts و pages_read_engagement و pages_show_list.',
          'انسخ الرمز الأولي إلى Access Token Debugger واضغط Debug ثم Extend Access Token للحصول على User Token ممدد (60 يوماً).',
          'عُد إلى Graph API Explorer والصق الرمز الممدد، ثم نفّذ الطلب: me/accounts?fields=id,name,access_token.',
          'انسخ قيمة access_token الخاصة بصفحتك (تبدأ بـ EAA...)؛ هذا هو رمز الصفحة الممدد الدائم الذي لا يتوقف ما لم تتغير كلمة المرور أو صلاحيات التطبيق.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));

        const grid = el('div', 'guide-copy-grid');
        grid.append(
          createCopyChip('Graph API Explorer', 'https://developers.facebook.com/tools/explorer/', true),
          createCopyChip('Access Token Debugger', 'https://developers.facebook.com/tools/debug/accesstoken/', true),
          createCopyChip('الصلاحيات المطلوبة', 'pages_manage_posts,pages_read_engagement,pages_show_list', true),
          createCopyChip('استعلام استخراج رمز الصفحة الدائم', 'me/accounts?fields=id,name,access_token', true)
        );
        body.append(list, grid);
      }
    );

    // 5. ربط الصفحة واختبار النشر الفوري
    createSection(
      'g-step-5',
      '05',
      'ربط الصفحة واختبار «نشر فوري الآن»',
      'التأكد من وصول المنشورات فعلياً إلى صفحتك على فيسبوك',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'انتقل إلى تبويب «الصفحات والجدولة».',
          'في نموذج «ربط وحفظ صفحة فيسبوك»، أدخل معرّف الصفحة الرقمي (Page ID) واسم الصفحة والرمز الممدد (EAA...) ثم اضغط «ربط وحفظ الصفحة».',
          'تأكد من ظهور الصفحة في قائمة «الصفحات المرتبطة» بحالة «مرتبط حقيقي · جاهز للنشر».',
          'من لوحة «اختبار منشور تجريبي مباشر» اختر الصفحة واضغط «اختبار منشور تجريبي مباشر»، أو أنشئ جدولة واضغط «نشر فوري الآن».',
          'تحقق من ظهور رمز الاستجابة 200 ومعرّف المنشور (post_id)، ثم افتح صفحتك على فيسبوك للتأكد من ظهور المنشور فعلياً.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));

        const goSched = el('button', 'btn btn-primary btn-sm', 'فتح الصفحات والجدولة');
        goSched.type = 'button';
        goSched.addEventListener('click', () => switchTab('scheduler'));
        body.append(list, goSched);
      }
    );

    // 6. المكتبة والجدولة اليومية
    createSection(
      'g-step-6',
      '06',
      'إدارة مكتبة المحتوى الموثّق والجدولة اليومية',
      'سياسة صفر اختلاق · ضبط المواعيد بتوقيت Asia/Aden (+03:00) · متابعة الطابور',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'أضف الآيات والأحاديث والأذكار من تبويب «مكتبة المحتوى» (يدوياً أو عبر الاستيراد الجماعي).',
          'تأكد من اعتماد العناصر المعلّقة في تبويب «المدقق الشرعي»؛ المحرك لا ينشر إلا المحتوى ذو الحالة «موثق».',
          'من تبويب «الصفحات والجدولة» اختر الصفحة والمحتوى (أو الاختيار الذكي التلقائي للأقل نشراً)، وحدّد نمط التكرار (يومي، أذكار الصباح، أذكار المساء، أذكار الفجر، أسبوعي، الجمعة).',
          'أدخل وقت التنفيذ بتوقيت Asia/Aden (+03:00) واضغط «حفظ الجدولة في الخادم».',
          'راقب حالات «طابور النشر الآلي»: «قيد الانتظار» (سينشر في موعده)، «منشور» (تم بنجاح وتولّد موعد الغد تلقائياً)، و«فشل» (راجع السبب في التحليلات ثم أعد المحاولة).'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));

        const btnRow = el('div', 'btn-row');
        const b1 = el('button', 'btn btn-secondary btn-sm', 'مكتبة المحتوى');
        b1.type = 'button';
        b1.addEventListener('click', () => switchTab('library'));
        const b2 = el('button', 'btn btn-secondary btn-sm', 'المدقق الشرعي');
        b2.type = 'button';
        b2.addEventListener('click', () => switchTab('verifier'));
        const b3 = el('button', 'btn btn-secondary btn-sm', 'التحليلات والسجلات');
        b3.type = 'button';
        b3.addEventListener('click', () => switchTab('analytics'));
        btnRow.append(b1, b2, b3);
        body.append(list, btnRow);
      }
    );

    // 7. التشغيل 24/7 عبر cron-job.org
    createSection(
      'g-step-7',
      '07',
      'تفعيل التشغيل التلقائي على مدار الساعة عبر cron-job.org',
      'إيقاظ الخادم وتنفيذ المهام المستحقة كل 5 دقائق باستجابة JSON مختصرة (< 200 بايت)',
      false,
      (body) => {
        const list = el('ol', 'guide-steps-list');
        [
          'افتح حسابك في https://cron-job.org واضغط Create cronjob.',
          'أدخل رابط المسار /api/v1/cron/tick (مع ?key=YOUR_CRON_SECRET_KEY إذا ضبطت CRON_SECRET_KEY في الخادم).',
          'حدّد التكرار إلى Every 5 minutes (كل 5 دقائق).',
          'تنبيه مهم: اترك خيار «ينتهي الجدول / Ends» متوقفاً (غير مُفعّل) لضمان استمرار العمل طوال العام دون توقف.',
          'اضغط Test run وتأكد من الحصول على رمز 200 OK واستجابة مختصرة بالشكل: {"ok":true,"scheduler":"active","due":0,"published":0,"failed":0}.'
        ].forEach((txt) => list.appendChild(el('li', '', txt)));

        const callout = el(
          'div',
          'guide-callout is-warn',
          'ملاحظة: استجابة /api/v1/cron/tick مصممة لتكون أقل من 200 بايت لتتوافق دائماً مع قيود الحجم في خدمات الكرون الخارجية مثل cron-job.org.'
        );

        const grid = el('div', 'guide-copy-grid');
        grid.append(
          createCopyChip('رابط الكرون (مع المفتاح)', apiBase + '/api/v1/cron/tick?key=YOUR_CRON_SECRET_KEY', true),
          createCopyChip('رابط الكرون (بدون مفتاح)', apiBase + '/api/v1/cron/tick', true)
        );
        body.append(list, callout, grid);
      }
    );

    // 8. الأسئلة الشائعة وحل الأعطال
    createSection(
      'g-step-8',
      '08',
      'الأسئلة الشائعة وحل الأعطال الشائعة',
      'انتهاء التوكن · الحد اليومي · الاستيقاظ على الخطط المجانية · تعديل النصوص والمواعيد',
      false,
      (body) => {
        const faqList = el('div', 'faq-list');
        const faqs = [
          [
            '1) ظهر خطأ انتهاء صلاحية التوكن (Error validating access token / expired)',
            'يحدث ذلك عند إدخال User Token مؤقت أو تغيير كلمة مرور حساب فيسبوك. الحل: استخرج Extended Page Access Token عبر الاستعلام me/accounts?fields=id,name,access_token ثم اضغط «تعديل الرمز/المعرّف» في تبويب «الصفحات والجدولة» واحفظ الرمز الجديد.'
          ],
          [
            '2) ظهرت رسالة «تم بلوغ الحد اليومي للنشر»',
            'هذا الحد لحماية صفحتك من النشر المفرط. يمكنك زيادته من تبويب «لوحة التحكم» ← «الحد اليومي للنشر» (حتى 50 منشوراً يومياً) ثم الحفظ.'
          ],
          [
            '3) لماذا يتأخر النشر بضع دقائق أحياناً على الخطط المجانية؟',
            'الاستضافات المجانية تدخل في وضع السكون بعد 15 دقيقة من الخمول، وتستغرق 30–50 ثانية للاستيقاظ. ضبط cron-job.org كل 5 دقائق يضمن إيقاظ الخادم وتنفيذ المهام تلقائياً بفارق دقائق بسيطة فقط.'
          ],
          [
            '4) كيف أعدّل النصوص أو المواعيد أو أوقف النشر مؤقتاً؟',
            'لتعديل نص أو حذفه اذهب إلى «مكتبة المحتوى». لتعديل وقت أو تكرار مهمة مجدولة قبل نشرها اضغط «تعديل» في «طابور النشر الآلي» (جميع الأوقات تُدخل وتُعرض بتوقيت Asia/Aden +03:00). ولإيقاف النشر مؤقتاً اضغط «إيقاف مؤقت» في لوحة التحكم.'
          ]
        ];
        faqs.forEach(([q, a]) => {
          const item = el('div', 'faq-item');
          item.appendChild(el('h4', '', q));
          item.appendChild(el('p', '', a));
          faqList.appendChild(item);
        });
        body.appendChild(faqList);
      }
    );

    // Wire TOC jump links
    sectionsMeta.forEach(([id, label]) => {
      const btn = el('button', 'guide-toc-btn', label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (openers[id]) openers[id](true);
        const target = document.getElementById(id);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      toc.appendChild(btn);
    });

    openAllBtn.addEventListener('click', () => sectionSetters.forEach((fn) => fn(true)));
    closeAllBtn.addEventListener('click', () => sectionSetters.forEach((fn) => fn(false)));

    return wrap;
  }

  global.AtharGuide = { buildGuideView };
})(window);