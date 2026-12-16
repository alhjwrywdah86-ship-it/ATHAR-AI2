(function (global) {
  const DEFAULT_API_BASE = '';
  const API_URL_STORAGE_KEY = 'athar_ai2_api_base_url';
  const TOKEN_STORAGE_KEY = 'athar_ai2_access_token';
  const USER_STORAGE_KEY = 'athar_ai2_user';
  const WORKSPACES_STORAGE_KEY = 'athar_ai2_workspaces';
  const ACTIVE_WORKSPACE_STORAGE_KEY = 'athar_ai2_active_workspace_id';

  const DEFAULT_GET_COPY_URL = 'https://wa.me/967717763050';

  const demoState = {
    workspace: {
      id: 'local-starter-ws',
      name: 'مساحة الصدقة الجارية',
      show_deceased_field: true,
      deceased_name: '',
      dedication_note: 'اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع',
      contact_email: '',
      get_copy_url: DEFAULT_GET_COPY_URL,
      engine_status: 'running',
      daily_post_limit: 6,
      timezone: 'Asia/Aden'
    },
    items: [
      {
        id: 'c1',
        category: 'quran',
        title: 'فضل الصدقة ومضاعفة الأجر',
        body_text:
          '﴿مَّثَلُ الَّذِينَ يُنفِقُونَ أَمْوَالَهُمْ فِي سَبِيلِ اللَّهِ كَمَثَلِ حَبَّةٍ أَنبَتَتْ سَبْعَ سَنَابِلَ فِي كُلِّ سُنبُلَةٍ مِّائَةُ حَبَّةٍ ۗ وَاللَّهُ يُضَاعِفُ لِمَن يَشَاءُ ۗ وَاللَّهُ وَاسِعٌ عَلِيمٌ﴾',
        source_reference: 'سورة البقرة - الآية 261',
        hadith_grade: '',
        tags: 'الصدقة,القرآن',
        verification_status: 'verified',
        publish_count: 0
      },
      {
        id: 'c2',
        category: 'hadith',
        title: 'الصدقة الجارية وأثرها بعد الممات',
        body_text:
          'عن أبي هريرة رضي الله عنه أن رسول الله ﷺ قال: «إِذَا مَاتَ الإنْسَانُ انْقَطَعَ عنْه عَمَلُهُ إِلَّا مِن ثَلَاثَةٍ: إِلَّا مِن صَدَقَةٍ جَارِيَةٍ، أَوْ عِلْمٍ يُنْتَفَعُ بِهِ، أَوْ وَلَدٍ صَالِحٍ يَدْعُو لَهُ».',
        source_reference: 'صحيح مسلم - رقم 1631',
        hadith_grade: 'صحيح',
        tags: 'الصدقة الجارية,الدعاء',
        verification_status: 'verified',
        publish_count: 0
      },
      {
        id: 'c3',
        category: 'athkar_dua',
        title: 'سيد الاستغفار',
        body_text:
          '«اللَّهُمَّ أَنْتَ رَبِّي لاَ إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي، فَإِنَّهُ لاَ يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ».',
        source_reference: 'صحيح البخاري - رقم 6306',
        hadith_grade: 'صحيح',
        tags: 'الاستغفار,الأذكار',
        verification_status: 'verified',
        publish_count: 0
      },
      {
        id: 'c4',
        category: 'sermon_quote',
        title: 'أثر الاستغفار في تفريج الهموم',
        body_text:
          'قال الحسن البصري رحمه الله: «أكثروا من الاستغفار في بيوتكم، وعلى موائدكم، وفي طرقكم، وفي أسواقكم، وفي مجالسكم؛ فإنكم لا تدرون متى تنزل المغفرة».',
        source_reference: 'مصنف ابن أبي شيبة',
        hadith_grade: '',
        tags: 'الاستغفار,السلف',
        verification_status: 'needs_review',
        publish_count: 0
      }
    ],
    accounts: [],
    schedules: [],
    logs: [],
    verificationLogs: []
  };

  function normalizeApiBase(url) {
    return String(url || '').trim().replace(/\s+/g, '').replace(/\/+$/, '');
  }

  function getApiBase() {
    const stored = localStorage.getItem(API_URL_STORAGE_KEY);
    if (stored && stored.trim()) {
      return normalizeApiBase(stored);
    }
    return DEFAULT_API_BASE;
  }

  function setApiBase(url) {
    const normalized = normalizeApiBase(url);
    if (!normalized) {
      localStorage.removeItem(API_URL_STORAGE_KEY);
      return '';
    }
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
    const activeWorkspaceId =
      localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY) || (workspaces[0] && workspaces[0].id) || '';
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
      throw new Error('يرجى إدخال رابط الخادم (API URL) في الشريط الجانبي وحفظ الاتصال أولاً');
    }
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    const headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
    const token = getToken();
    if (token && !headers['Authorization']) {
      headers['Authorization'] = 'Bearer ' + token;
    }

    const method = ((options && options.method) || 'GET').toUpperCase();
    const fetchOpts = Object.assign(method === 'GET' ? { cache: 'no-store' } : {}, options, { headers });
    const resp = await fetch(base + cleanPath, fetchOpts);
    const data = await resp.json().catch(() => ({}));

    if (
      resp.status === 401 &&
      !cleanPath.startsWith('/api/v1/auth/login') &&
      !cleanPath.startsWith('/api/v1/auth/register')
    ) {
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

  async function downloadCsv(path, filename) {
    const base = getApiBase();
    if (!base) throw new Error('يرجى الاتصال بالخادم السحابي أولاً');
    const token = getToken();
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    const resp = await fetch(base + cleanPath, {
      headers: token ? { Authorization: 'Bearer ' + token } : {}
    });
    if (!resp.ok) throw new Error('تعذر تصدير التقرير');
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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

  // --- Timezone-safe Asia/Aden (+03:00) <-> UTC helpers (zero double-offset drift) ---
  function parseServerTimestampUtc(iso) {
    if (!iso) return null;
    if (iso instanceof Date) {
      return Number.isNaN(iso.getTime()) ? null : iso;
    }
    let raw = String(iso).trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
      raw = raw.replace(' ', 'T') + 'Z';
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function getTimezoneOffsetMinutes(tzName, utcDate) {
    const cleanTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    if (cleanTz === 'Asia/Aden' || cleanTz === 'Asia/Riyadh' || cleanTz === 'Asia/Kuwait') {
      return 180; // Strictly +03:00 year-round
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
      return 180;
    }
  }

  function formatOffsetIsoSuffix(offsetMinutes) {
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMinutes);
    const hh = String(Math.floor(abs / 60)).padStart(2, '0');
    const mm = String(abs % 60).padStart(2, '0');
    return sign + hh + ':' + mm;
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

  // Returns wall-clock YYYY-MM-DDTHH:mm in Asia/Aden (+03:00). Defaults to now + 5 minutes.
  function utcIsoToAdenInput(iso, tzName) {
    const d = parseServerTimestampUtc(iso) || new Date(Date.now() + 5 * 60000);
    const targetTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    const offsetMinutes = getTimezoneOffsetMinutes(targetTz, d);
    const shifted = new Date(d.getTime() + offsetMinutes * 60000);
    return shifted.toISOString().slice(0, 16);
  }

  // Sends explicit ISO 8601 with +03:00 offset (or exact workspace offset) so server stores UTC once cleanly.
  function adenInputToExplicitIso(localVal, tzName) {
    const targetTz = String(tzName || 'Asia/Aden').trim() || 'Asia/Aden';
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(localVal || '').trim());
    if (!match) {
      const fallbackWall = utcIsoToAdenInput(null, targetTz);
      const offsetMin = getTimezoneOffsetMinutes(targetTz, new Date());
      return fallbackWall + ':00' + formatOffsetIsoSuffix(offsetMin);
    }
    const approxDate = new Date(
      Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), 0)
    );
    const offsetMinutes = getTimezoneOffsetMinutes(targetTz, approxDate);
    return match[1] + '-' + match[2] + '-' + match[3] + 'T' + match[4] + ':' + match[5] + ':00' + formatOffsetIsoSuffix(offsetMinutes);
  }

  function adenInputToUtcIso(localVal, tzName) {
    const explicit = adenInputToExplicitIso(localVal, tzName);
    const parsed = new Date(explicit);
    return Number.isNaN(parsed.getTime()) ? new Date(Date.now() + 5 * 60000).toISOString() : parsed.toISOString();
  }

  function workspaceBackupKey(workspaceId) {
    return 'athar_ai2_ws_backup_' + String(workspaceId || 'default');
  }

  function saveWorkspaceBackup(workspace) {
    if (!workspace || !workspace.id) return;
    localStorage.setItem(workspaceBackupKey(workspace.id), JSON.stringify(workspace));
  }

  function loadWorkspaceBackup(workspaceId) {
    try {
      const raw = localStorage.getItem(workspaceBackupKey(workspaceId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function isValidEmail(email) {
    const clean = String(email || '').trim();
    if (!clean) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
  }

  function isValidOptionalUrl(raw) {
    const clean = String(raw || '').trim();
    if (!clean) return true;
    return /^(https?:\/\/|mailto:|tel:)/i.test(clean);
  }

  function generateDedicationTemplates(deceasedName, workspaceName, showDeceased) {
    const person = showDeceased ? String(deceasedName || '').trim() : '';
    const wsTitle = String(workspaceName || '').trim() || 'منصة أثر';
    if (person) {
      return [
        {
          id: 'deceased_mercy',
          label: 'دعاء شامل للفقيد',
          text:
            'صدقة جارية على روح ' +
            person +
            ' — اللهم اغفر له وارحمه، وعافه واعف عنه، وأكرم نزله، ووسّع مدخله، واجعل هذا العمل نوراً وأثراً لا ينقطع في ميزان حسناته.'
        },
        {
          id: 'deceased_light',
          label: 'دعاء قصير مؤثر',
          text:
            'صدقة جارية عن ' +
            person +
            ' رحمه الله — اللهم آنس وحشته وأنِر قبره وتقبّل كل حرف وذكر في صحائف أعماله.'
        },
        {
          id: 'parents_dua',
          label: 'دعاء للوالدين / العائلة',
          text:
            'صدقة جارية على روح ' +
            person +
            ' — اللهم ارحمهما كما ربّياني صغيراً، واجمعنا بهما في الفردوس الأعلى من غير حساب ولا سابق عذاب.'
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
        id: 'general_dawah',
        label: 'رسالة ترحيب دعوية عامة',
        text: 'منصة إيمانية لنشر القرآن الكريم والسنة الصحيحة والأذكار المأثورة — اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع.'
      },
      {
        id: 'general_charity',
        label: 'صدقة جارية عامة',
        text: 'صدقة جارية لوجه الله الكريم — اللهم اغفر للمسلمين والمسلمات وتقبّل منا صالح الأعمال.'
      },
      {
        id: 'parents_general',
        label: 'دعاء للوالدين والأهل',
        text: 'صدقة جارية عنّي وعن والديّ وأهلي والمسلمين أجمعين — اللهم اغفر لنا وارحمنا وتقبّل منا.'
      },
      {
        id: 'card_footer_general',
        label: 'صيغة مخصصة للبطاقات',
        text: wsTitle + ' · انشر الخير ليعمّ الأجر ويبقى الأثر.'
      }
    ];
  }

  global.AtharApi = {
    DEFAULT_GET_COPY_URL,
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
    downloadCsv,
    normalizePageIdInput,
    normalizeTokenInput,
    maskTokenHint,
    isSimulationToken,
    isSimulationAccount,
    saveWorkspaceBackup,
    loadWorkspaceBackup,
    isValidEmail,
    isValidOptionalUrl,
    generateDedicationTemplates,
    formatAdenDateTime,
    utcIsoToAdenInput,
    adenInputToExplicitIso,
    adenInputToUtcIso,
    demoState
  };
})(window);