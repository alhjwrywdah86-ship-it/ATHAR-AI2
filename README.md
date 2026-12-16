# ATHAR AI | أثر — اجعل الخير أثراً لا ينقطع

منصة SaaS واستضافة ذاتية لنشر المحتوى الإيماني الموثق آلياً عبر صفحات التواصل الاجتماعي كـ **صدقة جارية**، مع مساحة تجريبية مهيأة افتراضياً باسم **«أثر طيب | لا ينقطع»** مهداة كصدقة جارية على روح الفقيد.

An automated, multi-tenant faith-based content publishing SaaS & self-hosted platform designed as an ongoing charity (*Sadaqah Jariyah*), built with strict religious authenticity verification (**ATHAR VERIFY**), encrypted Meta Graph API token storage, an interactive Islamic Visual Card Designer, and smart recurring scheduling (**ATHAR ENGINE**).

---

## المزايا والوحدات الأساسية (Core Modules)

1. **لوحة التحكم الرئيسية (`Main Dashboard & Engine Control`)**: مؤشرات الأداء الفورية، صحة الأنظمة، التحكم بمحرك النشر (`تشغيل` / `إيقاف مؤقت` / `استئناف` / `إيقاف` / `إعادة محاولة الفاشلة`)، والتبديل بين المساحات المعزولة.
2. **مكتبة المحتوى الإيماني (`Content Library`)**: مزوّدة ببيانات أولية موثقة من القرآن الكريم والأحاديث الصحيحة وأذكار الصباح والمساء والأدعية النبوية، مع استيراد جماعي (JSON/CSV/سطور) ومنع تكرار المنشورات الحديثة.
3. **المدقق الشرعي (`ATHAR VERIFY`)**: سياسة صفر تأليف ديني؛ تقييم آلي ويدوي بثلاث حالات (`verified` موثق، `needs_review` يحتاج مراجعة، `rejected` غير معتمد) مع سجل تدقيق كامل في `verification_logs`.
4. **مصمم البطاقات الدعوية (`Islamic Visual Card Designer`)**: محرك HTML5 Canvas مدمج بـ 4 قوالب إسلامية (`emerald_classic`, `royal_gold`, `night_serenity`, `minimal_parchment`) ومقاسات (`1:1`, `4:5`, `9:16`) وتذييل إهداء الصدقة الجارية، مع تنزيل PNG وربط مباشر بالجدولة.
5. **ربط الصفحات ومحرك النشر الآلي (`ATHAR ENGINE & Meta Graph API v21.0`)**: تشفير رموز الوصول (`Fernet` في FastAPI / `AES-256-GCM` في Node.js) على الخادم، وجدولة ذكية (مرة واحدة، يومي، أذكار الفجر، أذكار المساء، سنن الجمعة).
6. **التحليلات وسجلات النشر (`Analytics & Audit Logs`)**: توزيع التصنيفات وحالات التدقيق وسجل العمليات وتصدير تقارير CSV.
7. **دليل الاستخدام العربي المدمج (`Built-in User Guide`)**: خطوات استخراج رمز Meta وربط الصفحة ونشر الواجهة والخادم على الاستضافات المجانية.

---

## هيكلية المستودع (Repository Structure)

```text
├── README.md
├── docs/
│   └── database-schema.sql          # PostgreSQL DDL (8 tables, UUIDs, indexes)
├── backend/                         # Python 3.11+ FastAPI Production Backend
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── core/
│       │   ├── config.py
│       │   └── security.py          # JWT, bcrypt, Fernet token encryption
│       ├── db/
│       │   ├── database.py          # PostgreSQL / SQLite session + auto-seed
│       │   └── models.py            # SQLAlchemy 2.0 ORM models
│       ├── services/
│       │   ├── verifier.py          # ATHAR VERIFY 3-tier verification pipeline
│       │   └── publisher.py         # ATHAR ENGINE scheduler & Meta Graph API v21.0
│       ├── api/
│       │   └── routes.py            # Workspace-isolated REST API (/api/v1/...)
│       └── main.py                  # FastAPI entrypoint + background scheduler
├── frontend/                        # Pure HTML5/CSS3/Vanilla JS Static Bundle (GitHub Pages)
│   ├── index.html
│   └── assets/
│       ├── css/rtl.css
│       └── js/
│           ├── api-client.js
│           ├── card-designer.js
│           └── app.js
├── server.ts                        # Node/Express Runtime Server (Live Preview + Gemini API)
└── src/                             # React + Tailwind Arabic RTL Web App (Live Preview)
```

---

## التشغيل السريع (Quickstart)

### 1. الخادم البرمجي (Python FastAPI Backend — Render / Railway / Koyeb / Local)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. الواجهة الساكنة (Static GitHub Pages Frontend)
ارفع محتوى مجلد `frontend/` مباشرة إلى GitHub Pages واضبط رابط الخادم (API URL) من الإعدادات داخل التطبيق، أو افتح `frontend/index.html` عبر خادم محلي:
```bash
python3 -m http.server 8080 -d frontend
```

### 3. بيئة المعاينة المباشرة (Full-Stack Node + React Runtime)
```bash
npm install
npm run dev
```

---

## الأمان وسياسة التوثيق الشرعي
- **تشفير التوكنات**: لا يُخزن أو يُرسل أي Meta Page Access Token كنص صريح؛ يُشفر على الخادم قبل الحفظ في قاعدة البيانات.
- **عزل المساحات**: كل استعلام وتعديل مقيّد بـ `workspace_id` ومُتحقق من ملكية المستخدم (`owner_user_id`).
- **حظر الاختلاق**: لا يولد الذكاء الاصطناعي آيات قرآنية أو أحاديث نبوية من الذاكرة، ولا ينشر المحرك أي نص إلا إذا كانت حالته `verified`.
