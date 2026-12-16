(function (global) {
  const DEFAULT_API_BASE = 'https://athar-ai-2a4q.onrender.com';
  const API_URL_STORAGE_KEY = 'athar_api_base_url';
  const TOKEN_STORAGE_KEY = 'athar_access_token';
  const USER_STORAGE_KEY = 'athar_user';
  const WORKSPACES_STORAGE_KEY = 'athar_workspaces';
  const ACTIVE_WORKSPACE_STORAGE_KEY = 'athar_active_workspace_id';

  const REAL_PILOT_PAGE_ID = '1451526404715614';
  const REAL_PILOT_PAGE_NAME = 'أثر طيب - لا ينقطع';
  const LEGACY_DEMO_PAGE_ID = '104829103847100';

  const demoState = {
    workspace: {
      id: 'demo-pilot-ws',
      name: 'أثر طيب | لا ينقطع',
      deceased_name: '',
      dedication_note: 'صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع',
      contact_email: '',
      engine_status: 'running',
      daily_post_limit: 6,
      timezone: 'Asia/Aden'
    },
    items: [
      {
        id: 'c1',
        category: 'quran',
        title: 'فضل الصدقة ومضاعفة الأجر',
        body_text: '﴿مَّثَلُ الَّذِينَ يُنفِقُونَ أَمْوَالَهُمْ فِي سَبِيلِ اللَّهِ كَمَثَلِ حَبَّةٍ أَنبَتَتْ سَبْعَ سَنَابِلَ فِي كُلِّ سُنبُلَةٍ مِّائَةُ حَبَّةٍ ۗ وَاللَّهُ يُضَاعِفُ لِمَن يَشَاءُ ۗ وَاللَّهُ وَاسِعٌ عَلِيمٌ﴾',
        source_reference: 'سورة البقرة - الآية 261',
        hadith_grade: '',
        verification_status: 'verified',
        publish_count: 1
      },
      {
        id: 'c2',
        category: 'hadith',
        title: 'الصدقة الجارية وأثرها بعد الممات',
        body_text: 'عن أبي هريرة رضي الله عنه أن رسول الله ﷺ قال: «إِذَا مَاتَ الإنْسَانُ انْقَطَعَ عنْه عَمَلُهُ إِلَّا مِن ثَلَاثَةٍ: إِلَّا مِن صَدَقَةٍ جَارِيَةٍ، أَوْ عِلْمٍ يُنْتَفَعُ بِهِ، أَوْ وَلَدٍ صَالِحٍ يَدْعُو لَهُ».',
        source_reference: 'صحيح مسلم - رقم 1631',
        hadith_grade: 'صحيح',
        verification_status: 'verified',
        publish_count: 1
      },
      {
        id: 'c3',
        category: 'athkar_dua',
        title: 'دعاء للفقيد بالمغفرة والرحمة',
        body_text: '«اللَّهُمَّ اغْفِرْ لَهُ وَارْحَمْهُ، وَعَافِهِ وَاعْفُ عَنْهُ، وَأَكْرِمْ نُزُلَهُ، وَوَسِّعْ مُدْخَلَهُ، وَاغْسِلْهُ بِالْمَاءِ وَالثَّلْجِ وَالْبَرَدِ».',
        source_reference: 'صحيح مسلم - رقم 963',
        hadith_grade: 'صحيح',
        verification_status: 'verified',
        publish_count: 0
      },
      {
        id: 'c4',
        category: 'sermon_quote',
        title: 'أثر الاستغفار في تفريج الهموم',
        body_text: 'قال الحسن البصري رحمه الله: «أكثروا من الاستغفار في بيوتكم، وعلى موائدكم، وفي طرقكم، وفي أسواقكم، وفي مجالسكم».',
        source_reference: 'مصنف ابن أبي شيبة',
        hadith_grade: '',
        verification_status: 'needs_review',
        publish_count: 0
      }
    ],
    accounts: [
      {
        id: 's1',
        platform: 'facebook',
        page_id: REAL_PILOT_PAGE_ID,
        page_name: REAL_PILOT_PAGE_NAME,
        token_hint: 'بانتظار إدخال الرمز الممدد',
        is_simulation: false,
        connection_status: 'disconnected'
      }
    ],
    schedules: [
      {
        id: 'sch1',
        content_id: 'c3',
        content_title: 'دعاء للفقيد بالمغفرة والرحمة',
        social_account_id: 's1',
        page_id: REAL_PILOT_PAGE_ID,
        page_name: REAL_PILOT_PAGE_NAME,
        platform: 'facebook',
        recurrence_rule: 'evening_adhkar',
        scheduled_for: new Date(Date.now() + 3600000).toISOString(),
        status: 'pending'
      }
    ],
    logs: [
      {
        id: 'log1',
        published_at: new Date(Date.now() - 7200000).toISOString(),
        page_id: REAL_PILOT_PAGE_ID,
        page_name: REAL_PILOT_PAGE_NAME,
        status: 'success',
        platform_post_id: REAL_PILOT_PAGE_ID + '_98234101'
      }
    ]
  };

  function normalizeApiBase(url) {
    return String(url || '').trim().replace(/\s+/g, '').replace(/\/+$/, '');
  }

  function getApiBase() {
    const stored = localStorage.getItem(API_URL_STORAGE_KEY);
    if (stored === null || !stored.trim()) {
      return DEFAULT_API_BASE;
    }
    return normalizeApiBase(stored);
  }

  function setApiBase(url) {
    const normalized = normalizeApiBase(url);
    localStorage.setItem(API_URL_STORAGE_KEY, normalized);
    return normalized;
  }

  function getToken() {
    const tok = localStorage.getItem(TOKEN_STORAGE_KEY) || sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';
    return tok.trim() || null;
  }

  function setToken(token) {
    const clean = String(token || '').trim();
    if (!clean) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      return;
    }
    localStorage.setItem(TOKEN_STORAGE_KEY, clean);
    sessionStorage.setItem(TOKEN_STORAGE_KEY, clean);
  }

  function setSession(session) {
    if (!session || !session.access_token) {
      clearSession();
      return;
    }
    setToken(session.access_token);
    if (session.user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
    }
    if (Array.isArray(session.workspaces)) {
      localStorage.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(session.workspaces));
    }
    if (session.active_workspace_id) {
      localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, String(session.active_workspace_id));
    }
  }

  function getSession() {
    const token = getToken();
    if (!token) return null;
    let user = null;
    let workspaces = [];
    try {
      user = JSON.parse(localStorage.getItem(USER_STORAGE_KEY) || 'null');
    } catch {
      user = null;
    }
    try {
      workspaces = JSON.parse(localStorage.getItem(WORKSPACES_STORAGE_KEY) || '[]');
      if (!Array.isArray(workspaces)) workspaces = [];
    } catch {
      workspaces = [];
    }
    const activeWorkspaceId = localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY) || (workspaces[0] && workspaces[0].id) || '';
    return { token, user, workspaces, activeWorkspaceId };
  }

  function setActiveWorkspaceId(workspaceId) {
    if (workspaceId) {
      localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, String(workspaceId));
    }
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(WORKSPACES_STORAGE_KEY);
    localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  }

  function hasLiveSession() {
    return Boolean(getApiBase() && getToken());
  }

  let onUnauthorizedCallback = null;
  function onUnauthorized(cb) {
    onUnauthorizedCallback = cb;
  }

  async function request(path, options) {
    const base = getApiBase();
    if (!base) {
      throw new Error('NO_API_BASE');
    }
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    const token = getToken();
    if (token && !headers['Authorization']) {
      headers['Authorization'] = 'Bearer ' + token;
    }

    const method = ((options && options.method) || 'GET').toUpperCase();
    const fetchOpts = Object.assign(
      method === 'GET' ? { cache: 'no-store' } : {},
      options,
      { headers }
    );
    const resp = await fetch(base + cleanPath, fetchOpts);
    const data = await resp.json().catch(() => ({}));

    if (resp.status === 401 && !cleanPath.startsWith('/api/v1/auth/login') && !cleanPath.startsWith('/api/v1/auth/register')) {
      clearSession();
      if (typeof onUnauthorizedCallback === 'function') {
        onUnauthorizedCallback();
      }
      throw new Error(data.detail || data.error || 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول');
    }

    if (!resp.ok) {
      const detailMsg = Array.isArray(data.detail)
        ? data.detail.map((d) => (d && d.msg ? d.msg : String(d))).filter(Boolean).join(' · ')
        : data.detail;
      throw new Error(detailMsg || data.error || 'خطأ في الخادم (' + resp.status + ')');
    }
    return data;
  }

  function normalizePageIdInput(raw) {
    const arabicDigits = {
      '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
      '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
      '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
      '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
    };
    return String(raw || '')
      .replace(/[٠-٩۰-۹]/g, (ch) => arabicDigits[ch] || ch)
      .replace(/\s+/g, '')
      .trim();
  }

  function normalizeTokenInput(raw) {
    return String(raw || '').replace(/\s+/g, '').trim();
  }

  function maskTokenHint(token) {
    const clean = normalizeTokenInput(token);
    if (!clean) return '••••••••';
    if (clean.length <= 6) return clean.slice(0, 2) + '••••';
    return clean.slice(0, 4) + '••••' + clean.slice(-4);
  }

  function isSimulationToken(tokenOrHint) {
    const val = String(tokenOrHint || '').trim().toUpperCase();
    return val.startsWith('MOCK') || val.startsWith('TEST') || val.startsWith('DEMO');
  }

  function isSimulationAccount(acc) {
    if (!acc) return false;
    if (typeof acc.is_simulation === 'boolean') return acc.is_simulation;
    return isSimulationToken(acc.token_hint);
  }

  function sanitizeAccountRecords(accounts, workspaceId) {
    if (!Array.isArray(accounts)) return [];
    const hasRealPilot = accounts.some((a) => String(a.page_id || '') === REAL_PILOT_PAGE_ID);
    const cleaned = [];
    const seen = new Set();

    accounts.forEach((acc) => {
      if (!acc) return;
      let pid = normalizePageIdInput(acc.page_id || '') || String(acc.page_id || '').trim();
      let pname = String(acc.page_name || '').trim();
      if (pid === LEGACY_DEMO_PAGE_ID) {
        if (hasRealPilot) return;
        pid = REAL_PILOT_PAGE_ID;
        pname = REAL_PILOT_PAGE_NAME;
      }
      if (!pname || pname.indexOf('وضع المحاكاة') !== -1) {
        pname = REAL_PILOT_PAGE_NAME;
      }
      const dedupeKey = (acc.platform || 'facebook') + ':' + pid;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      cleaned.push({
        id: acc.id,
        workspace_id: acc.workspace_id || workspaceId,
        platform: acc.platform || 'facebook',
        page_id: pid || REAL_PILOT_PAGE_ID,
        page_name: pname,
        token_hint: acc.token_hint || 'EAA••••',
        is_simulation: isSimulationAccount(acc),
        token_expires_at: acc.token_expires_at || null,
        connection_status: acc.connection_status || 'connected',
        created_at: acc.created_at || new Date().toISOString()
      });
    });
    return cleaned;
  }

  function backupKeyForWorkspace(workspaceId) {
    return 'athar_accounts_backup_' + String(workspaceId || 'default');
  }

  function schedulesBackupKeyForWorkspace(workspaceId) {
    return 'athar_schedules_backup_' + String(workspaceId || 'default');
  }

  function saveAccountsBackup(workspaceId, accounts) {
    if (!Array.isArray(accounts)) return;
    const sanitized = sanitizeAccountRecords(accounts, workspaceId);
    localStorage.setItem(backupKeyForWorkspace(workspaceId), JSON.stringify(sanitized));
  }

  function loadAccountsBackup(workspaceId) {
    try {
      const raw = localStorage.getItem(backupKeyForWorkspace(workspaceId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? sanitizeAccountRecords(parsed, workspaceId) : null;
    } catch {
      return null;
    }
  }

  function saveSchedulesBackup(workspaceId, schedules) {
    if (!Array.isArray(schedules)) return;
    const sanitized = schedules.map((s) => ({
      id: s.id,
      workspace_id: s.workspace_id || workspaceId,
      content_id: s.content_id || null,
      content_title: s.content_title || 'اختيار ذكي تلقائي (من الموثق)',
      social_account_id: s.social_account_id,
      page_id: s.page_id === LEGACY_DEMO_PAGE_ID ? REAL_PILOT_PAGE_ID : (s.page_id || REAL_PILOT_PAGE_ID),
      page_name: !s.page_name || s.page_name.indexOf('وضع المحاكاة') !== -1 ? REAL_PILOT_PAGE_NAME : s.page_name,
      platform: s.platform || 'facebook',
      recurrence_rule: s.recurrence_rule || 'once',
      scheduled_for: s.scheduled_for,
      status: s.status || 'pending'
    }));
    localStorage.setItem(schedulesBackupKeyForWorkspace(workspaceId), JSON.stringify(sanitized));
  }

  function loadSchedulesBackup(workspaceId) {
    try {
      const raw = localStorage.getItem(schedulesBackupKeyForWorkspace(workspaceId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function parseServerTimestampUtc(iso) {
    if (!iso) return null;
    if (iso instanceof Date) {
      return Number.isNaN(iso.getTime()) ? null : iso;
    }
    let raw = String(iso).trim();
    if (!raw) return null;
    // Normalize naive timestamps (no Z or +/-HH:MM offset) as UTC
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
      raw = raw.replace(' ', 'T') + 'Z';
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function getTimezoneOffsetMinutes(tzName, utcDate) {
    const cleanTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    if (cleanTz === 'Asia/Aden' || cleanTz === 'Asia/Riyadh') {
      return 180; // Fixed UTC+03:00 year-round, independent of browser/device ICU data
    }
    if (cleanTz === 'Asia/Dubai') {
      return 240;
    }
    if (cleanTz === 'UTC' || cleanTz === 'Etc/UTC') {
      return 0;
    }
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: cleanTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).formatToParts(utcDate);
      const map = {};
      parts.forEach((p) => {
        map[p.type] = p.value;
      });
      const hr = map.hour === '24' ? '00' : map.hour;
      const asUtc = Date.UTC(
        Number(map.year),
        Number(map.month) - 1,
        Number(map.day),
        Number(hr),
        Number(map.minute),
        Number(map.second)
      );
      return Math.round((asUtc - utcDate.getTime()) / 60000);
    } catch {
      return 180; // Asia/Aden UTC+03:00 fallback
    }
  }

  function formatAdenDateTime(iso, tzName) {
    const d = parseServerTimestampUtc(iso);
    if (!d) return iso ? String(iso) : '—';
    const targetTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    const offsetMinutes = getTimezoneOffsetMinutes(targetTz, d);
    const shifted = new Date(d.getTime() + offsetMinutes * 60000);
    try {
      return new Intl.DateTimeFormat('ar-EG', {
        timeZone: 'UTC',
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(shifted);
    } catch {
      return shifted.toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function utcIsoToAdenInput(iso, tzName) {
    const d = parseServerTimestampUtc(iso) || new Date(Date.now() + 5 * 60000);
    const targetTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    const offsetMinutes = getTimezoneOffsetMinutes(targetTz, d);
    const shifted = new Date(d.getTime() + offsetMinutes * 60000);
    return shifted.toISOString().slice(0, 16);
  }

  function adenInputToUtcIso(localVal, tzName) {
    if (!localVal) return new Date(Date.now() + 5 * 60000).toISOString();
    const targetTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(localVal).trim());
    if (!match) {
      const parsed = parseServerTimestampUtc(localVal);
      return parsed ? parsed.toISOString() : new Date(Date.now() + 5 * 60000).toISOString();
    }
    const naiveUtcMs = Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      0
    );
    const offset1 = getTimezoneOffsetMinutes(targetTz, new Date(naiveUtcMs));
    const approxUtc = new Date(naiveUtcMs - offset1 * 60000);
    const offset2 = getTimezoneOffsetMinutes(targetTz, approxUtc);
    return new Date(naiveUtcMs - offset2 * 60000).toISOString();
  }

  function workspaceBackupKey(workspaceId) {
    return 'athar_workspace_backup_' + String(workspaceId || 'default');
  }

  function localWorkspacesListKey() {
    return 'athar_local_workspaces_list';
  }

  function saveWorkspaceBackup(workspace) {
    if (!workspace || !workspace.id) return;
    const clean = {
      id: workspace.id,
      owner_user_id: workspace.owner_user_id || '',
      name: String(workspace.name || '').trim() || 'مساحة الصدقة الجارية',
      deceased_name: String(workspace.deceased_name || '').trim(),
      dedication_note: String(workspace.dedication_note || '').trim(),
      contact_email: String(workspace.contact_email || '').trim().toLowerCase(),
      timezone: String(workspace.timezone || 'Asia/Aden').trim() || 'Asia/Aden',
      engine_status: workspace.engine_status || 'running',
      daily_post_limit: Math.min(50, Math.max(1, Number(workspace.daily_post_limit) || 6))
    };
    localStorage.setItem(workspaceBackupKey(clean.id), JSON.stringify(clean));
  }

  function loadWorkspaceBackup(workspaceId) {
    try {
      const raw = localStorage.getItem(workspaceBackupKey(workspaceId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.id ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveLocalWorkspaces(list) {
    if (!Array.isArray(list)) return;
    localStorage.setItem(localWorkspacesListKey(), JSON.stringify(list));
  }

  function loadLocalWorkspaces() {
    try {
      const raw = localStorage.getItem(localWorkspacesListKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  function isValidEmail(email) {
    const clean = String(email || '').trim();
    if (!clean) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
  }

  function generateDedicationTemplates(deceasedName, workspaceName) {
    const person = String(deceasedName || '').trim();
    const wsTitle = String(workspaceName || '').trim() || 'أثر';
    if (person) {
      return [
        {
          id: 'deceased_mercy',
          label: 'دعاء شامل للفقيد',
          text: 'صدقة جارية على روح ' + person + ' — اللهم اغفر له وارحمه، وعافه واعف عنه، وأكرم نزله، ووسّع مدخله، واجعل هذا العمل نوراً وأثراً لا ينقطع في ميزان حسناته.'
        },
        {
          id: 'deceased_light',
          label: 'دعاء قصير مؤثر',
          text: 'صدقة جارية عن ' + person + ' رحمه الله — اللهم آنس وحشته وأنِر قبره وتقبّل كل حرف وذكر في صحائف أعماله.'
        },
        {
          id: 'parents_dua',
          label: 'دعاء للوالدين / العائلة',
          text: 'صدقة جارية على روح ' + person + ' — اللهم ارحمهما كما ربّياني صغيراً، واجمعنا بهما في الفردوس الأعلى من غير حساب ولا سابق عذاب.'
        },
        {
          id: 'card_footer',
          label: 'صيغة مخصصة للبطاقات',
          text: wsTitle + ' · صدقة جارية على روح ' + person + ' — لا تنسوه من صالح دعائكم.'
        }
      ];
    }
    return [
      {
        id: 'general_charity',
        label: 'صدقة جارية عامة',
        text: 'صدقة جارية لوجه الله الكريم — اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع إلى يوم الدين.'
      },
      {
        id: 'parents_general',
        label: 'دعاء للوالدين والأهل',
        text: 'صدقة جارية عنّي وعن والديّ وأهلي والمسلمين أجمعين — اللهم اغفر لنا وارحمنا وتقبّل منا صالح الأعمال.'
      },
      {
        id: 'deceased_general',
        label: 'دعاء لفقيد',
        text: 'صدقة جارية على روح الفقيد — اللهم اغفر له وارحمه وعافه واعف عنه واجعل قبره روضة من رياض الجنة.'
      },
      {
        id: 'card_footer_general',
        label: 'صيغة مخصصة للبطاقات',
        text: wsTitle + ' · اجعل الخير أثراً لا ينقطع — انشرها بنية الصدقة الجارية.'
      }
    ];
  }

  const GUIDE_LICENSE_STORAGE_KEY = 'athar_guide_license_config';
  const DEFAULT_GUIDE_LICENSE = {
    provider_name: 'وضاح أحمد حسن الزليل',
    phone: '00967717763050',
    email: '',
    order_url: 'https://wa.me/967717763050',
    license_note:
      'للحصول على نسخة كاملة من نظام ATHAR AI | أثر أو طلب ترخيص تشغيل تجاري لعملائك مع الدعم الفني، يمكنك التقديم عبر الرابط أو بيانات التواصل التالية.'
  };

  function getGuideLicenseConfig() {
    try {
      const raw = localStorage.getItem(GUIDE_LICENSE_STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT_GUIDE_LICENSE);
      const parsed = JSON.parse(raw);
      return Object.assign({}, DEFAULT_GUIDE_LICENSE, parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      return Object.assign({}, DEFAULT_GUIDE_LICENSE);
    }
  }

  function saveGuideLicenseConfig(cfg) {
    const clean = {
      provider_name: String((cfg && cfg.provider_name) || '').trim() || DEFAULT_GUIDE_LICENSE.provider_name,
      phone: String((cfg && cfg.phone) || '').trim() || DEFAULT_GUIDE_LICENSE.phone,
      email: String((cfg && cfg.email) || '').trim().toLowerCase(),
      order_url: String((cfg && cfg.order_url) || '').trim() || DEFAULT_GUIDE_LICENSE.order_url,
      license_note: String((cfg && cfg.license_note) || '').trim() || DEFAULT_GUIDE_LICENSE.license_note
    };
    localStorage.setItem(GUIDE_LICENSE_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function resetGuideLicenseConfig() {
    localStorage.removeItem(GUIDE_LICENSE_STORAGE_KEY);
    return Object.assign({}, DEFAULT_GUIDE_LICENSE);
  }

  global.AtharApi = {
    DEFAULT_API_BASE,
    REAL_PILOT_PAGE_ID,
    REAL_PILOT_PAGE_NAME,
    LEGACY_DEMO_PAGE_ID,
    normalizeApiBase,
    getApiBase,
    setApiBase,
    getToken,
    setToken,
    setSession,
    getSession,
    setActiveWorkspaceId,
    clearSession,
    hasLiveSession,
    onUnauthorized,
    request,
    normalizePageIdInput,
    normalizeTokenInput,
    maskTokenHint,
    isSimulationToken,
    isSimulationAccount,
    sanitizeAccountRecords,
    saveAccountsBackup,
    loadAccountsBackup,
    saveSchedulesBackup,
    loadSchedulesBackup,
    saveWorkspaceBackup,
    loadWorkspaceBackup,
    saveLocalWorkspaces,
    loadLocalWorkspaces,
    isValidEmail,
    generateDedicationTemplates,
    DEFAULT_GUIDE_LICENSE,
    getGuideLicenseConfig,
    saveGuideLicenseConfig,
    resetGuideLicenseConfig,
    formatAdenDateTime,
    utcIsoToAdenInput,
    adenInputToUtcIso,
    demoState
  };
})(window);
