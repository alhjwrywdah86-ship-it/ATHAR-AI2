(function () {
  const CATEGORY_LABELS = {
    quran: 'القرآن الكريم',
    hadith: 'الحديث الشريف',
    athkar_dua: 'الأذكار والأدعية',
    sermon_quote: 'المواعظ والحكم',
    general: 'منشورات عامة'
  };

  const STATUS_LABELS = {
    verified: 'موثق',
    needs_review: 'يحتاج مراجعة',
    rejected: 'غير معتمد'
  };

  const ENGINE_LABELS = {
    running: 'يعمل بانتظام',
    paused: 'متوقف مؤقتاً',
    stopped: 'متوقف'
  };

  const RECURRENCE_LABELS = {
    once: 'مرة واحدة',
    daily: 'نشر يومي',
    morning_adhkar: 'أذكار الصباح (يومي)',
    fajr_adhkar: 'أذكار الفجر (يومي)',
    evening_adhkar: 'أذكار المساء (يومي)',
    weekly: 'نشر أسبوعي',
    friday_special: 'سنن يوم الجمعة (أسبوعي)'
  };

  const SCHED_STATUS_LABELS = {
    pending: 'قيد الانتظار',
    processing: 'جاري النشر',
    published: 'منشور',
    failed: 'فشل',
    cancelled: 'ملغي'
  };

  const VALID_TABS = new Set(['dashboard', 'library', 'verifier', 'cards', 'scheduler', 'analytics', 'guide']);
  const savedTab = sessionStorage.getItem('athar_ai2_active_tab');
  let activeTab = savedTab && VALID_TABS.has(savedTab) ? savedTab : 'dashboard';
  let activeWorkspaceId = window.AtharApi.demoState.workspace.id;
  let workspaces = [window.AtharApi.demoState.workspace];

  const viewport = document.getElementById('viewport');
  const wsSelect = document.getElementById('workspace-select');
  const toastBox = document.getElementById('toast-box');
  const connectionLabel = document.getElementById('connection-mode-label');
  const userBadge = document.getElementById('user-badge');
  const openAuthBtn = document.getElementById('open-auth-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const apiInput = document.getElementById('api-base-input');
  const saveApiBtn = document.getElementById('save-api-btn');
  const authModal = document.getElementById('auth-modal');
  const closeAuthBtn = document.getElementById('close-auth-btn');
  const authForm = document.getElementById('auth-form');
  const authNameInput = document.getElementById('auth-name');
  const authEmailInput = document.getElementById('auth-email');
  const authPasswordInput = document.getElementById('auth-password');
  const registerSubmitBtn = document.getElementById('register-submit-btn');
  const topbarGetCopyBtn = document.getElementById('topbar-get-copy-btn');
  const footerGetCopyBtn = document.getElementById('footer-get-copy-btn');

  let schedulerEditPageId = null;
  let schedulerEditScheduleId = null;
  let schedulerTestResult = null;
  let schedulerPollTimer = null;
  let cardDesignerSelectedId = '';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showToast(msg, isError) {
    toastBox.textContent = msg;
    toastBox.className = isError ? 'toast error' : 'toast';
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastBox.classList.add('hidden');
    }, 4500);
  }

  function stopSchedulerPolling() {
    if (schedulerPollTimer) {
      clearInterval(schedulerPollTimer);
      schedulerPollTimer = null;
    }
  }

  function syncGetCopyButtons(rawUrl) {
    const clean = String(rawUrl || '').trim();
    const isValid = clean && /^(https?:\/\/|mailto:|tel:)/i.test(clean);
    [topbarGetCopyBtn, footerGetCopyBtn].forEach((btn) => {
      if (!btn) return;
      if (isValid) {
        btn.href = clean;
        btn.classList.remove('hidden');
      } else {
        btn.classList.add('hidden');
      }
    });
  }

  function populateWorkspaces() {
    wsSelect.replaceChildren();
    workspaces.forEach((ws) => {
      const opt = el('option', '', ws.name);
      opt.value = ws.id;
      wsSelect.appendChild(opt);
    });
    if (workspaces.some((w) => w.id === activeWorkspaceId)) {
      wsSelect.value = activeWorkspaceId;
    } else if (workspaces[0]) {
      activeWorkspaceId = workspaces[0].id;
      wsSelect.value = activeWorkspaceId;
    }
    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
    if (activeWs) {
      syncGetCopyButtons(activeWs.get_copy_url);
    }
  }

  function syncAuthUI() {
    const session = window.AtharApi.getSession();
    const isLive = window.AtharApi.hasLiveSession();

    if (isLive && session) {
      openAuthBtn.classList.add('hidden');
      logoutBtn.classList.remove('hidden');

      const userLabel = session.user
        ? (session.user.full_name || '') + (session.user.email ? ' · ' + session.user.email : '')
        : 'مستخدم موثق';
      userBadge.textContent = userLabel.trim();
      userBadge.classList.remove('hidden');

      connectionLabel.textContent = 'متصل بالخادم السحابي';
      connectionLabel.className = 'meta-text status-verified';
    } else {
      openAuthBtn.classList.remove('hidden');
      logoutBtn.classList.add('hidden');
      userBadge.textContent = '';
      userBadge.classList.add('hidden');

      connectionLabel.textContent = window.AtharApi.getApiBase()
        ? 'رابط الخادم محفوظ (غير مسجل الدخول)'
        : 'وضع العرض المحلي';
      connectionLabel.className = 'meta-text';
    }
  }

  async function fetchLiveOrDemo(path, fallback) {
    if (!window.AtharApi.hasLiveSession()) {
      return fallback;
    }
    return await window.AtharApi.request(path);
  }

  function syncWorkspaceState(updatedWs) {
    if (!updatedWs || !updatedWs.id) return;
    const idx = workspaces.findIndex((w) => w.id === updatedWs.id);
    if (idx >= 0) {
      workspaces[idx] = Object.assign({}, workspaces[idx], updatedWs);
    } else {
      workspaces.push(updatedWs);
    }
    if (updatedWs.id === window.AtharApi.demoState.workspace.id) {
      Object.assign(window.AtharApi.demoState.workspace, updatedWs);
    }
    window.AtharApi.saveWorkspaceBackup(updatedWs);
    if (window.AtharApi.hasLiveSession()) {
      const sess = window.AtharApi.getSession();
      if (sess) {
        window.AtharApi.setSession({
          access_token: sess.token,
          user: sess.user,
          workspaces: workspaces,
          active_workspace_id: activeWorkspaceId
        });
      }
    }
    populateWorkspaces();
  }

  async function switchTab(tabId) {
    if (!VALID_TABS.has(tabId)) return;
    stopSchedulerPolling();
    activeTab = tabId;
    sessionStorage.setItem('athar_ai2_active_tab', tabId);

    document.querySelectorAll('#nav-list .nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });

    if (tabId === 'dashboard') await renderDashboard();
    else if (tabId === 'library') await renderLibrary();
    else if (tabId === 'verifier') await renderVerifier();
    else if (tabId === 'cards') await renderCards();
    else if (tabId === 'scheduler') await renderScheduler();
    else if (tabId === 'analytics') await renderAnalytics();
    else if (tabId === 'guide') renderGuide();
  }

  // --- Create New Workspace Modal ---
  function openNewWorkspaceModal() {
    const existing = document.getElementById('new-workspace-modal');
    if (existing) existing.remove();

    const backdrop = el('div', 'modal-backdrop');
    backdrop.id = 'new-workspace-modal';
    const card = el('div', 'modal-card');
    card.style.maxWidth = '520px';

    const head = el('div', 'modal-head');
    head.appendChild(el('h3', '', 'إنشاء مساحة جديدة'));
    const closeBtn = el('button', 'btn btn-secondary btn-sm', 'إغلاق');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => backdrop.remove());
    head.appendChild(closeBtn);
    card.appendChild(head);

    const form = el('form', 'form-stack');
    form.noValidate = true;

    const nameIn = el('input', 'input');
    nameIn.placeholder = 'مثال: مساحة الصدقة الجارية أو اسم مبادرتك الدعوية';
    nameIn.required = true;

    const showDecCheck = document.createElement('input');
    showDecCheck.type = 'checkbox';
    showDecCheck.checked = true;
    const showDecLabel = el('label', 'checkbox-row');
    showDecLabel.append(
      showDecCheck,
      el('span', '', 'إظهار حقل «اسم الفقيد / المُهدى إليه الأجر» (ألغِ التحديد للمنصات الدعوية العامة)')
    );

    const decWrap = el('div', 'form-stack');
    decWrap.style.gap = '6px';
    decWrap.appendChild(el('label', 'field-label', 'اسم الفقيد / المُهدى إليه الأجر'));
    const decIn = el('input', 'input');
    decIn.placeholder = 'اختياري';
    decWrap.appendChild(decIn);

    showDecCheck.addEventListener('change', () => {
      decWrap.classList.toggle('hidden', !showDecCheck.checked);
    });

    const noteIn = el('textarea', 'textarea');
    noteIn.rows = 2;
    noteIn.placeholder = 'عبارة الترحيب أو الإهداء الرئيسية...';

    const genBtn = el('button', 'btn btn-secondary btn-sm', 'توليد صيغة جاهزة');
    genBtn.type = 'button';
    genBtn.addEventListener('click', () => {
      const templates = window.AtharApi.generateDedicationTemplates(
        decIn.value,
        nameIn.value,
        showDecCheck.checked
      );
      noteIn.value = templates[0].text;
    });

    const emailIn = el('input', 'input ltr');
    emailIn.type = 'email';
    emailIn.placeholder = 'email@example.com (اختياري)';

    const copyUrlIn = el('input', 'input ltr');
    copyUrlIn.type = 'url';
    copyUrlIn.value = window.AtharApi.DEFAULT_GET_COPY_URL;
    copyUrlIn.placeholder = 'https://wa.me/... (اتركه فارغاً لإخفاء الزر)';

    const row = el('div', 'field-grid-2');
    const tzSel = el('select', 'select ltr');
    ['Asia/Aden', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Africa/Cairo', 'UTC'].forEach((tz) => {
      const opt = el('option', '', tz);
      opt.value = tz;
      tzSel.appendChild(opt);
    });
    tzSel.value = 'Asia/Aden';

    const limIn = el('input', 'input ltr mono');
    limIn.type = 'number';
    limIn.min = 1;
    limIn.max = 50;
    limIn.value = 6;
    row.append(tzSel, limIn);

    const saveBtn = el('button', 'btn btn-primary', 'إنشاء وتفعيل المساحة');
    saveBtn.type = 'submit';

    const duaBar = el('div', 'dua-generator-bar');
    duaBar.append(el('label', 'field-label', 'عبارة الترحيب / الإهداء الرئيسية'), genBtn);

    form.append(
      el('label', 'field-label', 'اسم المساحة / المنصة'),
      nameIn,
      showDecLabel,
      decWrap,
      duaBar,
      noteIn,
      el('label', 'field-label', 'البريد الإلكتروني للتواصل / الإشعارات'),
      emailIn,
      el('label', 'field-label', 'رابط زر «احصل على نسختك الخاصة»'),
      copyUrlIn,
      el('label', 'field-label', 'المنطقة الزمنية والحد اليومي الأقصى للنشر'),
      row,
      saveBtn
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const wsName = nameIn.value.trim();
      const showDec = Boolean(showDecCheck.checked);
      const decName = showDec ? decIn.value.trim() : '';
      const emailVal = emailIn.value.trim().toLowerCase();
      const copyUrlVal = copyUrlIn.value.trim();

      if (wsName.length < 2) {
        showToast('يرجى إدخال اسم المساحة (حرفان على الأقل)', true);
        nameIn.focus();
        return;
      }
      if (!window.AtharApi.isValidEmail(emailVal)) {
        showToast('صيغة البريد الإلكتروني غير صحيحة', true);
        emailIn.focus();
        return;
      }
      if (!window.AtharApi.isValidOptionalUrl(copyUrlVal)) {
        showToast('رابط زر «احصل على نسختك الخاصة» يجب أن يبدأ بـ https:// أو http://', true);
        copyUrlIn.focus();
        return;
      }

      const noteVal =
        noteIn.value.trim() ||
        window.AtharApi.generateDedicationTemplates(decName, wsName, showDec)[0].text;
      const limVal = Math.min(50, Math.max(1, Number(limIn.value) || 6));
      const tzVal = tzSel.value || 'Asia/Aden';

      saveBtn.disabled = true;
      saveBtn.textContent = 'جاري الإنشاء...';
      try {
        let createdWs;
        if (window.AtharApi.hasLiveSession()) {
          const res = await window.AtharApi.request('/api/v1/workspaces', {
            method: 'POST',
            body: JSON.stringify({
              name: wsName,
              show_deceased_field: showDec,
              deceased_name: decName,
              dedication_note: noteVal,
              contact_email: emailVal,
              get_copy_url: copyUrlVal,
              timezone: tzVal,
              daily_post_limit: limVal
            })
          });
          createdWs = res.workspace;
        } else {
          createdWs = {
            id: 'local-ws-' + Date.now(),
            name: wsName,
            show_deceased_field: showDec,
            deceased_name: decName,
            dedication_note: noteVal,
            contact_email: emailVal,
            get_copy_url: copyUrlVal,
            timezone: tzVal,
            engine_status: 'running',
            daily_post_limit: limVal
          };
        }
        activeWorkspaceId = createdWs.id;
        window.AtharApi.setActiveWorkspaceId(activeWorkspaceId);
        syncWorkspaceState(createdWs);
        backdrop.remove();
        showToast('تم إنشاء مساحة «' + createdWs.name + '» بنجاح');
        await renderDashboard();
      } catch (err) {
        showToast(err.message || 'تعذر إنشاء المساحة الجديدة', true);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'إنشاء وتفعيل المساحة';
      }
    });

    card.appendChild(form);
    backdrop.appendChild(card);
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
  }

  // --- 1. Dashboard ---
  async function renderDashboard() {
    const demo = window.AtharApi.demoState;
    const isLive = window.AtharApi.hasLiveSession();
    const session = window.AtharApi.getSession();
    const localBaseWs = workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace;
    const localBackup = window.AtharApi.loadWorkspaceBackup(activeWorkspaceId);
    const localEffectiveWs = Object.assign({}, localBaseWs, localBackup || {});
    let data;

    try {
      data = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/dashboard', {
        workspace: localEffectiveWs,
        kpis: {
          total_library: demo.items.length,
          verified_count: demo.items.filter((i) => i.verification_status === 'verified').length,
          needs_review_count: demo.items.filter((i) => i.verification_status === 'needs_review').length,
          scheduled_count: demo.schedules.filter((s) => s.status === 'pending').length,
          published_count: demo.logs.filter((l) => l.status === 'success').length,
          failed_count: demo.logs.filter((l) => l.status === 'failed').length,
          connected_pages: demo.accounts.length,
          published_today: 0,
          daily_post_limit: localEffectiveWs.daily_post_limit || 6
        },
        health: {
          engine: localEffectiveWs.engine_status || 'running',
          facebook_connected: demo.accounts.length > 0,
          database: 'local',
          scheduler: 'local',
          ai_verifier: 'rule_engine'
        },
        recent_logs: demo.logs.slice(0, 6)
      });
    } catch (err) {
      showToast(err.message || 'تعذر جلب بيانات لوحة التحكم من الخادم', true);
      syncAuthUI();
      return;
    }

    if (data && data.workspace) {
      syncWorkspaceState(data.workspace);
    }

    const wsData = Object.assign(
      {
        id: activeWorkspaceId,
        name: 'مساحة الصدقة الجارية',
        show_deceased_field: true,
        deceased_name: '',
        dedication_note: '',
        contact_email: (session && session.user && session.user.email) || '',
        get_copy_url: window.AtharApi.DEFAULT_GET_COPY_URL,
        timezone: 'Asia/Aden',
        engine_status: 'running',
        daily_post_limit: 6
      },
      data.workspace || {}
    );
    syncGetCopyButtons(wsData.get_copy_url);

    const wrap = el('div', 'form-stack');

    // Hero Summary & Engine Controls
    const hero = el('section', 'card card-emerald form-stack');
    const engineStatus = wsData.engine_status || 'running';
    const modeNote = isLive ? 'متصل بالخادم السحابي' : 'وضع العرض المحلي';

    const heroTopRow = el('div', 'hero-top-row');
    const heroMeta = el(
      'div',
      'meta-text',
      'مساحة النشر الإيماني · ' +
        (wsData.timezone || 'Asia/Aden') +
        ' · حالة المحرك: ' +
        (ENGINE_LABELS[engineStatus] || engineStatus) +
        ' · ' +
        modeNote
    );
    const newWsBtn = el('button', 'btn btn-secondary btn-sm', '+ مساحة جديدة');
    newWsBtn.type = 'button';
    newWsBtn.addEventListener('click', openNewWorkspaceModal);
    heroTopRow.append(heroMeta, newWsBtn);
    hero.appendChild(heroTopRow);

    const heroTitle = el('h2', '', wsData.name);
    heroTitle.style.margin = '0';
    hero.appendChild(heroTitle);

    const heroDeceasedPill = el('div', 'dedication-pill');
    function updateHeroDeceasedDisplay(showField, deceasedName) {
      const clean = String(deceasedName || '').trim();
      if (showField && clean) {
        heroDeceasedPill.textContent = 'إهداء الصدقة الجارية على روح: ' + clean;
        heroDeceasedPill.classList.remove('hidden');
      } else {
        heroDeceasedPill.textContent = '';
        heroDeceasedPill.classList.add('hidden');
      }
    }
    updateHeroDeceasedDisplay(Boolean(wsData.show_deceased_field), wsData.deceased_name);
    hero.appendChild(heroDeceasedPill);

    const heroNoteEl = el(
      'p',
      'meta-text',
      wsData.dedication_note || 'اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع'
    );
    heroNoteEl.style.margin = '0';
    heroNoteEl.style.fontSize = '0.9rem';
    heroNoteEl.style.color = 'var(--text-main)';
    hero.appendChild(heroNoteEl);

    const heroContactStrip = el('div', 'workspace-meta-strip');
    function renderHeroContactStrip(emailVal, tzVal, limitVal) {
      heroContactStrip.replaceChildren();
      const emailChip = el('span', 'workspace-email-chip');
      emailChip.appendChild(el('span', '', 'البريد المرتبط:'));
      emailChip.appendChild(el('strong', 'ltr mono', emailVal || 'غير محدد (يمكن إضافته أدناه)'));
      heroContactStrip.appendChild(emailChip);
      heroContactStrip.appendChild(el('span', '', 'المنطقة الزمنية: ' + (tzVal || 'Asia/Aden')));
      heroContactStrip.appendChild(el('span', '', 'الحد اليومي الأقصى: ' + (limitVal || 6) + ' منشورات'));
    }
    renderHeroContactStrip(wsData.contact_email, wsData.timezone, wsData.daily_post_limit);
    hero.appendChild(heroContactStrip);

    const controls = el('div', 'btn-row');
    const engineButtons = [];
    ['start', 'pause', 'stop', 'retry_failed'].forEach((act) => {
      const labels = {
        start: 'تشغيل النشر',
        pause: 'إيقاف مؤقت',
        stop: 'إيقاف',
        retry_failed: 'إعادة محاولة الفاشلة'
      };
      const btn = el(
        'button',
        act === 'start' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm',
        labels[act]
      );
      btn.type = 'button';
      engineButtons.push(btn);

      btn.addEventListener('click', async () => {
        if (window.AtharApi.hasLiveSession()) {
          engineButtons.forEach((b) => (b.disabled = true));
          try {
            const res = await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/engine/' + act,
              { method: 'POST' }
            );
            showToast(res.message || 'تم تنفيذ أمر المحرك على الخادم السحابي');
            await renderDashboard();
          } catch (err) {
            showToast(err.message || 'فشل إرسال الأمر إلى الخادم', true);
            syncAuthUI();
          } finally {
            engineButtons.forEach((b) => (b.disabled = false));
          }
        } else {
          const nextStatus =
            act === 'start'
              ? 'running'
              : act === 'pause'
                ? 'paused'
                : act === 'stop'
                  ? 'stopped'
                  : wsData.engine_status;
          syncWorkspaceState(Object.assign({}, wsData, { engine_status: nextStatus }));
          showToast('تم تحديث حالة المحرك في وضع العرض المحلي');
          renderDashboard();
        }
      });
      controls.appendChild(btn);
    });
    hero.appendChild(controls);
    wrap.appendChild(hero);

    // KPI Grid
    const kpiGrid = el('section', 'kpi-grid');
    [
      ['إجمالي المكتبة (الموثق)', (data.kpis.total_library || 0) + ' (' + (data.kpis.verified_count || 0) + ')'],
      ['المنشورات المجدولة', data.kpis.scheduled_count || 0],
      ['المنشورات المنشورة', data.kpis.published_count || 0],
      ['النشر اليوم / الحد', (data.kpis.published_today || 0) + ' / ' + (wsData.daily_post_limit || 6)]
    ].forEach(([label, val]) => {
      const box = el('div', 'card card-kpi');
      box.appendChild(el('div', 'meta-text', label));
      box.appendChild(el('div', 'kpi-value', val));
      kpiGrid.appendChild(box);
    });
    wrap.appendChild(kpiGrid);

    // White-Label Workspace & Customization Form
    const settingsCard = el('section', 'card card-gold form-stack');
    const settingsHead = el('div', 'card-header-row');
    settingsHead.appendChild(el('h3', '', 'تخصيص بيانات المنصة والمساحة (White-Label Settings)'));
    settingsHead.appendChild(el('span', 'card-badge is-gold', 'تخصيص كامل دون تعديل الكود'));
    settingsCard.appendChild(settingsHead);
    settingsCard.appendChild(
      el(
        'p',
        'meta-text',
        'عدّل اسم المنصة، وحالة حقل الفقيد، وعبارة الترحيب أو الإهداء، والبريد الإلكتروني، والحد اليومي الأقصى، ورابط زر «احصل على نسختك الخاصة».'
      )
    );

    const settingsForm = el('form', 'form-stack');
    settingsForm.id = 'workspace-settings-form';
    settingsForm.noValidate = true;

    const showDeceasedCheck = document.createElement('input');
    showDeceasedCheck.type = 'checkbox';
    showDeceasedCheck.checked = wsData.show_deceased_field !== false;
    const showDeceasedToggleLabel = el('label', 'checkbox-row');
    showDeceasedToggleLabel.append(
      showDeceasedCheck,
      el('span', '', 'تفعيل وإظهار حقل «اسم الفقيد / المُهدى إليه الأجر» (ألغِ التحديد إذا كانت المنصة دعوية عامة)')
    );

    const rowA = el('div', 'field-grid-2');

    const nameField = el('div', 'form-stack');
    nameField.style.gap = '6px';
    nameField.appendChild(el('label', 'field-label', 'اسم المساحة / المنصة'));
    const wsNameInput = el('input', 'input');
    wsNameInput.id = 'ws-name-input';
    wsNameInput.type = 'text';
    wsNameInput.placeholder = 'مثال: مساحة الصدقة الجارية أو اسم منصتك';
    wsNameInput.value = wsData.name || '';
    nameField.appendChild(wsNameInput);

    const deceasedField = el('div', 'form-stack' + (showDeceasedCheck.checked ? '' : ' hidden'));
    deceasedField.style.gap = '6px';
    deceasedField.appendChild(el('label', 'field-label', 'اسم الفقيد / المُهدى إليه الأجر'));
    const wsDeceasedInput = el('input', 'input');
    wsDeceasedInput.id = 'ws-deceased-input';
    wsDeceasedInput.type = 'text';
    wsDeceasedInput.placeholder = 'اختياري (مثال: المرحوم بإذن الله ...)';
    wsDeceasedInput.value = wsData.deceased_name || '';
    deceasedField.appendChild(wsDeceasedInput);

    showDeceasedCheck.addEventListener('change', () => {
      deceasedField.classList.toggle('hidden', !showDeceasedCheck.checked);
    });

    rowA.append(nameField, deceasedField);

    // Dedication / Welcome Note + Preset Generator
    const dedicationField = el('div', 'form-stack');
    dedicationField.style.gap = '6px';
    const duaBar = el('div', 'dua-generator-bar');
    duaBar.appendChild(el('label', 'field-label', 'عبارة الترحيب أو الإهداء الرئيسية'));

    const duaTools = el('div', 'btn-row');
    const duaTemplateSelect = el('select', 'select');
    duaTemplateSelect.style.width = 'auto';
    [
      ['0', 'صيغة شاملة (صدقة / دعوية)'],
      ['1', 'عبارة قصيرة مؤثرة'],
      ['2', 'دعاء للوالدين والعائلة'],
      ['3', 'صيغة مخصصة للبطاقات']
    ].forEach(([idx, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = idx;
      duaTemplateSelect.appendChild(opt);
    });
    const generateDuaBtn = el('button', 'btn btn-secondary btn-sm', 'توليد صيغة جاهزة');
    generateDuaBtn.type = 'button';
    duaTools.append(duaTemplateSelect, generateDuaBtn);
    duaBar.appendChild(duaTools);

    const wsDedicationInput = el('textarea', 'textarea');
    wsDedicationInput.id = 'ws-dedication-input';
    wsDedicationInput.rows = 3;
    wsDedicationInput.placeholder = 'اكتب عبارة الترحيب أو الإهداء الرئيسية...';
    wsDedicationInput.value = wsData.dedication_note || '';

    generateDuaBtn.addEventListener('click', () => {
      const templates = window.AtharApi.generateDedicationTemplates(
        wsDeceasedInput.value,
        wsNameInput.value,
        showDeceasedCheck.checked
      );
      const picked = templates[Number(duaTemplateSelect.value) || 0] || templates[0];
      wsDedicationInput.value = picked.text;
      showToast('تم توليد الصيغة الجاهزة — يمكنك تعديلها أو حفظها مباشرة');
    });

    dedicationField.append(duaBar, wsDedicationInput);

    // Email + Copy URL + Timezone + Daily Post Limit
    const rowB = el('div', 'field-grid-2');

    const emailField = el('div', 'form-stack');
    emailField.style.gap = '6px';
    emailField.appendChild(el('label', 'field-label', 'البريد الإلكتروني للتواصل أو الإشعارات'));
    const wsEmailInput = el('input', 'input ltr');
    wsEmailInput.id = 'ws-email-input';
    wsEmailInput.type = 'email';
    wsEmailInput.placeholder = 'name@example.com';
    wsEmailInput.value = wsData.contact_email || '';
    emailField.appendChild(wsEmailInput);

    const syncEmailLabel = el('label', 'checkbox-row' + (isLive ? '' : ' hidden'));
    const syncEmailCheck = document.createElement('input');
    syncEmailCheck.type = 'checkbox';
    syncEmailCheck.checked = false;
    syncEmailLabel.append(syncEmailCheck, el('span', '', 'تحديث بريد تسجيل الدخول للحساب أيضاً'));
    emailField.appendChild(syncEmailLabel);

    const copyUrlField = el('div', 'form-stack');
    copyUrlField.style.gap = '6px';
    copyUrlField.appendChild(
      el('label', 'field-label', 'رابط زر «احصل على نسختك الخاصة» (اتركه فارغاً لإخفاء الزر)')
    );
    const wsCopyUrlInput = el('input', 'input ltr');
    wsCopyUrlInput.id = 'ws-copy-url-input';
    wsCopyUrlInput.type = 'url';
    wsCopyUrlInput.placeholder = 'https://wa.me/967717763050';
    wsCopyUrlInput.value = wsData.get_copy_url !== undefined ? wsData.get_copy_url : window.AtharApi.DEFAULT_GET_COPY_URL;
    copyUrlField.appendChild(wsCopyUrlInput);

    rowB.append(emailField, copyUrlField);

    const rowC = el('div', 'field-grid-2');
    const tzField = el('div', 'form-stack');
    tzField.style.gap = '6px';
    tzField.appendChild(el('label', 'field-label', 'المنطقة الزمنية'));
    const tzSelect = el('select', 'select ltr');
    tzSelect.id = 'ws-timezone-select';
    ['Asia/Aden', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kuwait', 'Africa/Cairo', 'UTC'].forEach((tz) => {
      const opt = el('option', '', tz);
      opt.value = tz;
      tzSelect.appendChild(opt);
    });
    tzSelect.value = wsData.timezone || 'Asia/Aden';
    tzField.appendChild(tzSelect);

    const limitField = el('div', 'form-stack');
    limitField.style.gap = '6px';
    limitField.appendChild(el('label', 'field-label', 'الحد اليومي الأقصى للنشر الآلي (1 إلى 50)'));
    const limitInput = el('input', 'input ltr mono');
    limitInput.id = 'ws-limit-input';
    limitInput.type = 'number';
    limitInput.min = 1;
    limitInput.max = 50;
    limitInput.value = wsData.daily_post_limit || 6;
    limitField.appendChild(limitInput);

    rowC.append(tzField, limitField);

    const settingsStatusBox = el('div', 'connect-status-box hidden');
    settingsStatusBox.id = 'ws-settings-status';

    function setSettingsStatus(msg, isError) {
      if (!msg) {
        settingsStatusBox.textContent = '';
        settingsStatusBox.className = 'connect-status-box hidden';
        return;
      }
      settingsStatusBox.textContent = msg;
      settingsStatusBox.className = 'connect-status-box ' + (isError ? 'is-error' : 'is-success');
    }

    const saveWsBtn = el('button', 'btn btn-primary btn-connect-submit', 'حفظ بيانات المساحة والإعدادات');
    saveWsBtn.id = 'ws-settings-submit-btn';
    saveWsBtn.type = 'submit';

    settingsForm.append(
      showDeceasedToggleLabel,
      rowA,
      dedicationField,
      rowB,
      rowC,
      settingsStatusBox,
      saveWsBtn
    );

    settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const nextName = wsNameInput.value.trim();
      const nextShowDeceased = Boolean(showDeceasedCheck.checked);
      const nextDeceased = nextShowDeceased ? wsDeceasedInput.value.trim() : '';
      const nextDedication = wsDedicationInput.value.trim();
      const nextEmail = wsEmailInput.value.trim().toLowerCase();
      const nextCopyUrl = wsCopyUrlInput.value.trim();
      const nextTz = tzSelect.value || 'Asia/Aden';
      const nextLimit = Math.min(50, Math.max(1, Number(limitInput.value) || 6));

      if (nextName.length < 2) {
        const msg = 'يرجى إدخال اسم المساحة / المنصة (حرفان على الأقل)';
        setSettingsStatus(msg, true);
        showToast(msg, true);
        wsNameInput.focus();
        return;
      }
      if (!window.AtharApi.isValidEmail(nextEmail)) {
        const msg = 'يرجى إدخال بريد إلكتروني صحيح الصيغة (مثال: name@example.com)';
        setSettingsStatus(msg, true);
        showToast(msg, true);
        wsEmailInput.focus();
        return;
      }
      if (!window.AtharApi.isValidOptionalUrl(nextCopyUrl)) {
        const msg = 'رابط زر «احصل على نسختك الخاصة» يجب أن يبدأ بـ https:// أو http://';
        setSettingsStatus(msg, true);
        showToast(msg, true);
        wsCopyUrlInput.focus();
        return;
      }

      setSettingsStatus('', false);
      saveWsBtn.disabled = true;
      saveWsBtn.textContent = 'جاري حفظ التعديلات...';

      try {
        let updatedWs = Object.assign({}, wsData, {
          name: nextName,
          show_deceased_field: nextShowDeceased,
          deceased_name: nextDeceased,
          dedication_note: nextDedication,
          contact_email: nextEmail,
          get_copy_url: nextCopyUrl,
          timezone: nextTz,
          daily_post_limit: nextLimit
        });

        if (window.AtharApi.hasLiveSession()) {
          const payload = {
            name: nextName,
            show_deceased_field: nextShowDeceased,
            deceased_name: nextDeceased,
            dedication_note: nextDedication,
            contact_email: nextEmail,
            get_copy_url: nextCopyUrl,
            update_account_email: Boolean(syncEmailCheck.checked),
            timezone: nextTz,
            daily_post_limit: nextLimit
          };

          const res = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/settings',
            {
              method: 'PATCH',
              body: JSON.stringify(payload)
            }
          );

          if (res && res.workspace) {
            updatedWs = Object.assign({}, updatedWs, res.workspace);
          }
          if (res && res.access_token) {
            window.AtharApi.setToken(res.access_token);
          }
          if (res && res.user) {
            const currentSess = window.AtharApi.getSession();
            if (currentSess) {
              window.AtharApi.setSession({
                access_token: (res && res.access_token) || currentSess.token,
                user: res.user,
                workspaces: workspaces,
                active_workspace_id: activeWorkspaceId
              });
              syncAuthUI();
            }
          }
        }

        syncWorkspaceState(updatedWs);
        syncGetCopyButtons(updatedWs.get_copy_url);

        heroTitle.textContent = updatedWs.name;
        updateHeroDeceasedDisplay(Boolean(updatedWs.show_deceased_field), updatedWs.deceased_name);
        heroNoteEl.textContent =
          updatedWs.dedication_note || 'اللهم تقبّل هذا العمل واجعله علماً يُنتفع به وأثراً طيباً لا ينقطع';
        renderHeroContactStrip(updatedWs.contact_email, updatedWs.timezone, updatedWs.daily_post_limit);
        heroMeta.textContent =
          'مساحة النشر الإيماني · ' +
          (updatedWs.timezone || 'Asia/Aden') +
          ' · حالة المحرك: ' +
          (ENGINE_LABELS[updatedWs.engine_status || 'running'] || updatedWs.engine_status) +
          ' · ' +
          modeNote;

        const kpiDailyVal = kpiGrid.querySelectorAll('.kpi-value')[3];
        if (kpiDailyVal) {
          kpiDailyVal.textContent = (data.kpis.published_today ?? 0) + ' / ' + (updatedWs.daily_post_limit || 6);
        }

        const okMsg = window.AtharApi.hasLiveSession()
          ? 'تم حفظ بيانات المساحة والإعدادات في قاعدة البيانات السحابية بنجاح'
          : 'تم حفظ بيانات المساحة محلياً بنجاح';
        setSettingsStatus(okMsg, false);
        showToast(okMsg);
      } catch (err) {
        const errMsg = (err && err.message) || 'تعذر حفظ بيانات المساحة';
        setSettingsStatus(errMsg, true);
        showToast(errMsg, true);
      } finally {
        saveWsBtn.disabled = false;
        saveWsBtn.textContent = 'حفظ بيانات المساحة والإعدادات';
      }
    });

    settingsCard.appendChild(settingsForm);
    wrap.appendChild(settingsCard);

    // Health & Quick Activity Grid
    const bottomGrid = el('div', 'split-grid');
    const healthCard = el('section', 'card card-emerald form-stack');
    healthCard.appendChild(el('h3', '', 'جاهزية مكونات المنصة'));
    const healthObj = data.health || {};
    [
      ['محرك النشر الآلي', ENGINE_LABELS[healthObj.engine] || healthObj.engine || 'يعمل'],
      ['ربط صفحات التواصل', healthObj.facebook_connected ? 'صفحة متصلة وجاهزة' : 'بانتظار ربط صفحتك'],
      ['قاعدة البيانات', healthObj.database === 'connected' ? 'متصلة ومستقرة' : 'وضع محلي'],
      ['مزود التدقيق الشرعي', healthObj.ai_verifier || 'rule_engine']
    ].forEach(([k, v]) => {
      const row = el('div', 'card-header-row');
      row.style.borderBottom = '1px solid #dcfce7';
      row.style.paddingBottom = '8px';
      row.append(el('span', 'meta-text', k), el('strong', 'field-label', v));
      healthCard.appendChild(row);
    });

    const recentCard = el('section', 'card form-stack');
    const recHead = el('div', 'card-header-row');
    recHead.appendChild(el('h3', '', 'آخر عمليات النشر'));
    const goAnalyticsBtn = el('button', 'btn btn-secondary btn-sm', 'السجل الكامل');
    goAnalyticsBtn.type = 'button';
    goAnalyticsBtn.addEventListener('click', () => switchTab('analytics'));
    recHead.appendChild(goAnalyticsBtn);
    recentCard.appendChild(recHead);

    const recentLogs = data.recent_logs || [];
    if (recentLogs.length === 0) {
      recentCard.appendChild(el('p', 'meta-text', 'لم تُسجّل عمليات نشر بعد في هذه المساحة.'));
    } else {
      const tableWrap = el('div', 'table-wrap');
      const table = el('table', 'table');
      table.innerHTML =
        '<thead><tr><th>الصفحة</th><th>الحالة</th><th>المرجع</th><th>التوقيت</th></tr></thead><tbody></tbody>';
      const tbody = table.querySelector('tbody');
      recentLogs.forEach((log) => {
        const tr = document.createElement('tr');
        tr.append(
          el('td', '', log.page_name || 'صفحة مرتبطة'),
          el(
            'td',
            log.status === 'success' ? 'status-verified' : 'status-rejected',
            log.status === 'success' ? 'تم النشر' : 'فشل'
          ),
          el('td', 'mono', log.platform_post_id || log.error_message || '—'),
          el('td', '', window.AtharApi.formatAdenDateTime(log.published_at, wsData.timezone))
        );
        tbody.appendChild(tr);
      });
      tableWrap.appendChild(table);
      recentCard.appendChild(tableWrap);
    }

    bottomGrid.append(healthCard, recentCard);
    wrap.appendChild(bottomGrid);
    viewport.replaceChildren(wrap);
  }

  // --- 2. Content Library ---
  async function renderLibrary() {
    const demo = window.AtharApi.demoState;
    let res;
    try {
      res = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/content', { items: demo.items });
    } catch (err) {
      showToast(err.message || 'تعذر تحميل المكتبة من الخادم', true);
      syncAuthUI();
      return;
    }

    const allItems = res.items || [];
    let searchTerm = '';
    let catFilter = 'all';
    let statusFilter = 'all';

    const wrap = el('div', 'form-stack');

    // Add Content Form
    const formCard = el('form', 'card card-emerald form-stack');
    formCard.appendChild(el('h3', '', 'إضافة نص إيماني جديد للمكتبة'));
    const fRow1 = el('div', 'field-grid-3');

    const catSel = el('select', 'select');
    Object.entries(CATEGORY_LABELS).forEach(([k, v]) => {
      const opt = el('option', '', v);
      opt.value = k;
      catSel.appendChild(opt);
    });
    catSel.value = 'hadith';

    const titleInput = el('input', 'input');
    titleInput.placeholder = 'العنوان';
    titleInput.required = true;

    const refInput = el('input', 'input');
    refInput.placeholder = 'المرجع (مثال: سورة البقرة - الآية 286 أو صحيح مسلم - 1631)';

    fRow1.append(catSel, titleInput, refInput);

    const fRow2 = el('div', 'field-grid-2');
    const gradeInput = el('input', 'input');
    gradeInput.placeholder = 'درجة الحديث (مثال: صحيح / حسن / متفق عليه)';
    const tagsInput = el('input', 'input');
    tagsInput.placeholder = 'الوسوم (مفصولة بفاصلة)';
    fRow2.append(gradeInput, tagsInput);

    const bodyInput = el('textarea', 'textarea');
    bodyInput.placeholder = 'النص الكامل...';
    bodyInput.required = true;

    const btnRow = el('div', 'btn-row');
    const submitBtn = el('button', 'btn btn-primary', 'حفظ وفحص شرعي');
    submitBtn.type = 'submit';
    const toggleBulkBtn = el('button', 'btn btn-secondary', 'استيراد جماعي');
    toggleBulkBtn.type = 'button';
    btnRow.append(submitBtn, toggleBulkBtn);

    formCard.append(fRow1, fRow2, bodyInput, btnRow);

    formCard.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (titleInput.value.trim().length < 2 || bodyInput.value.trim().length < 5) {
        showToast('يرجى إدخال العنوان والنص الكامل', true);
        return;
      }
      if (window.AtharApi.hasLiveSession()) {
        submitBtn.disabled = true;
        try {
          const created = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/content',
            {
              method: 'POST',
              body: JSON.stringify({
                category: catSel.value,
                title: titleInput.value.trim(),
                body_text: bodyInput.value.trim(),
                source_reference: refInput.value.trim(),
                hadith_grade: gradeInput.value.trim(),
                tags: tagsInput.value.trim()
              })
            }
          );
          const vStatus = created.verification && created.verification.status;
          showToast('تمت إضافة النص وتدقيقه (' + (STATUS_LABELS[vStatus] || 'تم الفحص') + ')');
          renderLibrary();
        } catch (err) {
          showToast(err.message || 'فشل حفظ النص', true);
        } finally {
          submitBtn.disabled = false;
        }
      } else {
        demo.items.unshift({
          id: 'c-' + Date.now(),
          category: catSel.value,
          title: titleInput.value.trim(),
          body_text: bodyInput.value.trim(),
          source_reference: refInput.value.trim(),
          hadith_grade: gradeInput.value.trim(),
          tags: tagsInput.value.trim(),
          verification_status: refInput.value.trim() ? 'verified' : 'needs_review',
          publish_count: 0
        });
        showToast('تمت إضافة النص في وضع العرض المحلي');
        renderLibrary();
      }
    });
    wrap.appendChild(formCard);

    // Bulk Import Card
    const bulkCard = el('form', 'card card-gold form-stack hidden');
    bulkCard.appendChild(el('h3', '', 'استيراد جماعي (سطور بصيغة: العنوان | النص | المرجع | الدرجة)'));
    const bulkCatSel = el('select', 'select');
    Object.entries(CATEGORY_LABELS).forEach(([k, v]) => {
      const opt = el('option', '', v);
      opt.value = k;
      bulkCatSel.appendChild(opt);
    });
    bulkCatSel.value = 'athkar_dua';
    const bulkText = el('textarea', 'textarea');
    bulkText.rows = 4;
    bulkText.placeholder = 'فضل التسبيح | سبحان الله وبحمده سبحان الله العظيم | صحيح البخاري - 7563 | متفق عليه';
    const bulkSubmitBtn = el('button', 'btn btn-amber', 'استيراد وتدقيق الكل');
    bulkSubmitBtn.type = 'submit';
    bulkCard.append(bulkCatSel, bulkText, bulkSubmitBtn);

    toggleBulkBtn.addEventListener('click', () => {
      bulkCard.classList.toggle('hidden');
    });

    bulkCard.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lines = bulkText.value
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length >= 5);
      if (lines.length === 0) {
        showToast('أدخل سطراً واحداً على الأقل للاستيراد', true);
        return;
      }
      const parsed = lines.map((line) => {
        const parts = line.split('|').map((p) => p.trim());
        return parts.length >= 2
          ? {
              category: bulkCatSel.value,
              title: parts[0],
              body_text: parts[1],
              source_reference: parts[2] || '',
              hadith_grade: parts[3] || ''
            }
          : {
              category: bulkCatSel.value,
              title: line.slice(0, 42),
              body_text: line,
              source_reference: '',
              hadith_grade: ''
            };
      });

      if (window.AtharApi.hasLiveSession()) {
        bulkSubmitBtn.disabled = true;
        try {
          const impRes = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/content/import',
            {
              method: 'POST',
              body: JSON.stringify({ items: parsed })
            }
          );
          showToast('تم استيراد ' + (impRes.imported_count || parsed.length) + ' مادة وتدقيقها');
          renderLibrary();
        } catch (err) {
          showToast(err.message || 'فشل الاستيراد الجماعي', true);
        } finally {
          bulkSubmitBtn.disabled = false;
        }
      } else {
        parsed.forEach((p, idx) => {
          demo.items.unshift({
            id: 'imp-' + Date.now() + '-' + idx,
            category: p.category,
            title: p.title,
            body_text: p.body_text,
            source_reference: p.source_reference,
            hadith_grade: p.hadith_grade,
            verification_status: p.source_reference ? 'verified' : 'needs_review',
            publish_count: 0
          });
        });
        showToast('تم استيراد ' + parsed.length + ' مادة محلياً');
        renderLibrary();
      }
    });
    wrap.appendChild(bulkCard);

    // Filter Bar
    const filterCard = el('section', 'card form-stack');
    const filterRow = el('div', 'field-grid-3');
    const searchInput = el('input', 'input');
    searchInput.placeholder = 'ابحث بالعنوان أو النص أو المرجع...';
    const filterCatSel = el('select', 'select');
    filterCatSel.appendChild(el('option', '', 'جميع التصنيفات')).value = 'all';
    Object.entries(CATEGORY_LABELS).forEach(([k, v]) => {
      const opt = el('option', '', v);
      opt.value = k;
      filterCatSel.appendChild(opt);
    });
    const filterStatusSel = el('select', 'select');
    [
      ['all', 'جميع الحالات'],
      ['verified', 'موثق'],
      ['needs_review', 'يحتاج مراجعة'],
      ['rejected', 'غير معتمد']
    ].forEach(([k, v]) => {
      const opt = el('option', '', v);
      opt.value = k;
      filterStatusSel.appendChild(opt);
    });
    filterRow.append(searchInput, filterCatSel, filterStatusSel);
    filterCard.appendChild(filterRow);
    wrap.appendChild(filterCard);

    const listContainer = el('div', 'form-stack');
    wrap.appendChild(listContainer);

    function openEditContentModal(item) {
      const existing = document.getElementById('edit-content-modal');
      if (existing) existing.remove();
      const backdrop = el('div', 'modal-backdrop');
      backdrop.id = 'edit-content-modal';
      const card = el('div', 'modal-card');
      card.style.maxWidth = '540px';
      const head = el('div', 'modal-head');
      head.appendChild(el('h3', '', 'تعديل النص وإعادة التدقيق'));
      const closeB = el('button', 'btn btn-secondary btn-sm', 'إغلاق');
      closeB.type = 'button';
      closeB.addEventListener('click', () => backdrop.remove());
      head.appendChild(closeB);
      card.appendChild(head);

      const eForm = el('form', 'form-stack');
      const eTitle = el('input', 'input');
      eTitle.value = item.title || '';
      eTitle.required = true;
      const eRef = el('input', 'input');
      eRef.value = item.source_reference || '';
      const eGrade = el('input', 'input');
      eGrade.value = item.hadith_grade || '';
      const eBody = el('textarea', 'textarea');
      eBody.rows = 4;
      eBody.value = item.body_text || '';
      eBody.required = true;
      const eSave = el('button', 'btn btn-primary', 'حفظ التعديلات وإعادة الفحص');
      eSave.type = 'submit';
      eForm.append(
        el('label', 'field-label', 'العنوان'),
        eTitle,
        el('label', 'field-label', 'المرجع / التخريج'),
        eRef,
        el('label', 'field-label', 'الدرجة'),
        eGrade,
        el('label', 'field-label', 'النص الكامل'),
        eBody,
        eSave
      );
      eForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (window.AtharApi.hasLiveSession()) {
          eSave.disabled = true;
          try {
            await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/content/' + item.id,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  title: eTitle.value.trim(),
                  source_reference: eRef.value.trim(),
                  hadith_grade: eGrade.value.trim(),
                  body_text: eBody.value.trim()
                })
              }
            );
            backdrop.remove();
            showToast('تم تحديث النص وإعادة تدقيقه');
            renderLibrary();
          } catch (err) {
            showToast(err.message || 'فشل التحديث', true);
          } finally {
            eSave.disabled = false;
          }
        } else {
          item.title = eTitle.value.trim();
          item.source_reference = eRef.value.trim();
          item.hadith_grade = eGrade.value.trim();
          item.body_text = eBody.value.trim();
          backdrop.remove();
          showToast('تم تحديث النص محلياً');
          renderLibrary();
        }
      });
      card.appendChild(eForm);
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);
    }

    function renderItemsList() {
      listContainer.replaceChildren();
      const q = searchTerm.trim().toLowerCase();
      const filtered = allItems.filter((item) => {
        if (catFilter !== 'all' && item.category !== catFilter) return false;
        if (statusFilter !== 'all' && item.verification_status !== statusFilter) return false;
        if (!q) return true;
        return (
          (item.title || '').toLowerCase().includes(q) ||
          (item.body_text || '').toLowerCase().includes(q) ||
          (item.source_reference || '').toLowerCase().includes(q)
        );
      });

      if (filtered.length === 0) {
        const empty = el('div', 'card');
        empty.appendChild(el('p', 'meta-text', 'لا توجد عناصر مطابقة للبحث أو التصفية الحالية.'));
        listContainer.appendChild(empty);
        return;
      }

      filtered.forEach((item) => {
        const card = el('article', 'card form-stack');
        const itemHead = el('div', 'card-header-row');
        itemHead.appendChild(
          el(
            'div',
            'meta-text',
            (CATEGORY_LABELS[item.category] || item.category) +
              (item.source_reference ? ' · ' + item.source_reference : '') +
              (item.hadith_grade ? ' · ' + item.hadith_grade : '')
          )
        );
        const badgeClass =
          item.verification_status === 'verified'
            ? 'mode-real'
            : item.verification_status === 'rejected'
              ? 'card-badge'
              : 'mode-mock';
        const statusBadge = el(
          'span',
          badgeClass,
          STATUS_LABELS[item.verification_status] || item.verification_status
        );
        if (item.verification_status === 'rejected') {
          statusBadge.style.background = '#fef2f2';
          statusBadge.style.borderColor = '#fca5a5';
          statusBadge.style.color = '#b91c1c';
        }
        itemHead.appendChild(statusBadge);
        card.appendChild(itemHead);
        card.appendChild(el('h4', '', item.title));
        card.appendChild(el('p', 'naskh', item.body_text));

        const footerRow = el('div', 'card-header-row');
        footerRow.appendChild(el('span', 'meta-text', 'مرات النشر: ' + (item.publish_count || 0)));

        const itemActions = el('div', 'btn-row');
        if (item.verification_status === 'verified') {
          const cardBtn = el('button', 'btn btn-secondary btn-sm', 'تصميم بطاقة');
          cardBtn.type = 'button';
          cardBtn.addEventListener('click', () => {
            cardDesignerSelectedId = item.id;
            switchTab('cards');
          });
          itemActions.appendChild(cardBtn);
        }

        const editBtn = el('button', 'btn btn-secondary btn-sm', 'تعديل');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => openEditContentModal(item));

        const delBtn = el('button', 'btn btn-danger btn-sm', 'حذف');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          if (window.AtharApi.hasLiveSession()) {
            try {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/content/' + item.id,
                { method: 'DELETE' }
              );
              showToast('تم حذف العنصر من المكتبة');
              renderLibrary();
            } catch (err) {
              showToast(err.message || 'تعذر حذف العنصر', true);
            }
          } else {
            const idx = demo.items.findIndex((x) => x.id === item.id);
            if (idx >= 0) demo.items.splice(idx, 1);
            showToast('تم حذف العنصر محلياً');
            renderLibrary();
          }
        });

        itemActions.append(editBtn, delBtn);
        footerRow.appendChild(itemActions);
        card.appendChild(footerRow);
        listContainer.appendChild(card);
      });
    }

    searchInput.addEventListener('input', () => {
      searchTerm = searchInput.value;
      renderItemsList();
    });
    filterCatSel.addEventListener('change', () => {
      catFilter = filterCatSel.value;
      renderItemsList();
    });
    filterStatusSel.addEventListener('change', () => {
      statusFilter = filterStatusSel.value;
      renderItemsList();
    });

    renderItemsList();
    viewport.replaceChildren(wrap);
  }

  // --- 3. ATHAR VERIFY ---
  async function renderVerifier() {
    const demo = window.AtharApi.demoState;
    let res;
    let logsRes = { logs: demo.verificationLogs || [] };
    try {
      res = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/content', { items: demo.items });
      if (window.AtharApi.hasLiveSession()) {
        logsRes = await window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/verify/logs');
      }
    } catch (err) {
      showToast(err.message || 'تعذر تحميل قائمة المراجعة', true);
      syncAuthUI();
      return;
    }

    const wrap = el('div', 'form-stack');

    // Top Grid: Policy + Instant Checker
    const topGrid = el('div', 'split-grid');
    const policyCard = el('section', 'card card-emerald form-stack');
    policyCard.appendChild(el('h3', '', 'سياسة صفر اختلاق (ATHAR VERIFY)'));
    policyCard.appendChild(
      el(
        'p',
        'meta-text',
        'يمر كل نص بثلاث حالات صارمة: «موثق» (يُسمح له بالنشر الآلي)، و«يحتاج مراجعة» (بانتظار اعتماد المشرف البشري)، و«غير معتمد» (محظور نهائياً).'
      )
    );

    const checkerCard = el('form', 'card card-gold form-stack');
    checkerCard.appendChild(el('h3', '', 'أداة الفحص الشرعي الفوري للنصوص'));
    const chkRow = el('div', 'field-grid-3');
    const chkCat = el('select', 'select');
    Object.entries(CATEGORY_LABELS).forEach(([k, v]) => {
      const opt = el('option', '', v);
      opt.value = k;
      chkCat.appendChild(opt);
    });
    chkCat.value = 'hadith';
    const chkRef = el('input', 'input');
    chkRef.placeholder = 'المرجع (السورة والآية أو الكتاب والرقم)';
    const chkGrade = el('input', 'input');
    chkGrade.placeholder = 'الدرجة (صحيح / حسن / متفق عليه)';
    chkRow.append(chkCat, chkRef, chkGrade);
    const chkBody = el('textarea', 'textarea');
    chkBody.placeholder = 'ألصق النص هنا لفحصه فورياً...';
    chkBody.required = true;
    const chkBtn = el('button', 'btn btn-primary btn-sm', 'فحص النص الآن');
    chkBtn.type = 'submit';
    const chkOut = el('div', 'response-box hidden');
    checkerCard.append(chkRow, chkBody, chkBtn, chkOut);

    checkerCard.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!window.AtharApi.hasLiveSession()) {
        chkOut.className = 'response-box is-success';
        chkOut.textContent = chkRef.value.trim()
          ? 'النتيجة المحلية: يحتاج استكمال التوثيق عبر الخادم السحابي'
          : 'النتيجة المحلية: ينقص المرجع (needs_review)';
        return;
      }
      chkBtn.disabled = true;
      try {
        const vr = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/verify/check',
          {
            method: 'POST',
            body: JSON.stringify({
              category: chkCat.value,
              title: 'فحص فوري',
              body_text: chkBody.value.trim(),
              source_reference: chkRef.value.trim(),
              hadith_grade: chkGrade.value.trim()
            })
          }
        );
        const v = vr.verification;
        chkOut.className = 'response-box ' + (v.status === 'verified' ? 'is-success' : 'is-error');
        chkOut.textContent =
          'الحكم: ' + (STATUS_LABELS[v.status] || v.status) + ' · ' + (v.notes || '') + ' (' + (v.reasons || []).join('، ') + ')';
      } catch (err) {
        chkOut.className = 'response-box is-error';
        chkOut.textContent = err.message || 'فشل الفحص';
      } finally {
        chkBtn.disabled = false;
      }
    });

    topGrid.append(policyCard, checkerCard);
    wrap.appendChild(topGrid);

    // Human Review Queue
    const pending = (res.items || []).filter((i) => i.verification_status === 'needs_review');
    const card = el('section', 'card card-gold form-stack');
    const verifierHead = el('div', 'card-header-row');
    verifierHead.appendChild(el('h3', '', 'طابور المراجعة البشرية (' + pending.length + ')'));
    verifierHead.appendChild(el('span', 'card-badge is-gold', 'تدقيق بشري إلزامي'));
    card.appendChild(verifierHead);

    if (pending.length === 0) {
      card.appendChild(el('p', 'meta-text', 'لا توجد عناصر بانتظار المراجعة حالياً.'));
    } else {
      pending.forEach((item) => {
        const row = el('div', 'card form-stack');
        row.appendChild(el('strong', '', item.title));
        row.appendChild(el('p', 'naskh', item.body_text));
        const notesIn = el('input', 'input');
        notesIn.placeholder = 'ملاحظة المراجع (اختياري)...';

        const actions = el('div', 'btn-row');
        const approveBtn = el('button', 'btn btn-primary btn-sm', 'اعتماد للنشر');
        approveBtn.type = 'button';
        const rejectBtn = el('button', 'btn btn-danger btn-sm', 'رفض وحظر');
        rejectBtn.type = 'button';

        async function submitDecision(statusVal) {
          if (window.AtharApi.hasLiveSession()) {
            try {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/verify/' + item.id + '/decision',
                {
                  method: 'POST',
                  body: JSON.stringify({
                    status: statusVal,
                    reviewer_notes: notesIn.value.trim() || (statusVal === 'verified' ? 'اعتماد بشري' : 'رفض بشري')
                  })
                }
              );
              showToast(statusVal === 'verified' ? 'تم اعتماد النص للنشر الآلي' : 'تم رفض النص وحظره');
              renderVerifier();
            } catch (err) {
              showToast(err.message || 'تعذر تسجيل القرار', true);
            }
          } else {
            item.verification_status = statusVal;
            showToast(statusVal === 'verified' ? 'تم اعتماد النص محلياً' : 'تم رفض النص محلياً');
            renderVerifier();
          }
        }

        approveBtn.addEventListener('click', () => submitDecision('verified'));
        rejectBtn.addEventListener('click', () => submitDecision('rejected'));

        actions.append(approveBtn, rejectBtn);
        row.append(notesIn, actions);
        card.appendChild(row);
      });
    }
    wrap.appendChild(card);

    // Verification Audit Logs
    const logs = logsRes.logs || [];
    if (logs.length > 0) {
      const logCard = el('section', 'card form-stack');
      logCard.appendChild(el('h3', '', 'سجل التدقيق الشرعي'));
      const tw = el('div', 'table-wrap');
      const tbl = el('table', 'table');
      tbl.innerHTML = '<thead><tr><th>العنوان</th><th>المدقق</th><th>الحكم</th><th>الملاحظات</th></tr></thead><tbody></tbody>';
      const tb = tbl.querySelector('tbody');
      logs.slice(0, 12).forEach((l) => {
        const tr = document.createElement('tr');
        tr.append(
          el('td', '', l.content_title || 'محتوى'),
          el('td', '', l.checked_by === 'human_reviewer' ? 'مراجع بشري' : 'مدقق أثر الآلي'),
          el('td', 'status-' + l.status, STATUS_LABELS[l.status] || l.status),
          el('td', '', l.reviewer_notes || '—')
        );
        tb.appendChild(tr);
      });
      tw.appendChild(tbl);
      logCard.appendChild(tw);
      wrap.appendChild(logCard);
    }

    viewport.replaceChildren(wrap);
  }

  // --- 4. Card Designer ---
  async function renderCards() {
    const demo = window.AtharApi.demoState;
    let res;
    try {
      res = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/content', { items: demo.items });
    } catch (err) {
      showToast(err.message || 'تعذر تحميل النصوص لمصمم البطاقات', true);
      syncAuthUI();
      return;
    }

    const verified = (res.items || []).filter((i) => i.verification_status === 'verified');
    if (verified.length === 0) {
      const emptyCard = el('section', 'card');
      emptyCard.appendChild(
        el('p', 'meta-text', 'لا توجد نصوص موثقة حالياً لتصميم بطاقة دعوية. قم باعتماد نص من المدقق الشرعي أولاً.')
      );
      viewport.replaceChildren(emptyCard);
      return;
    }

    const grid = el('div', 'split-grid');
    const ctrl = el('div', 'card card-emerald form-stack');
    ctrl.appendChild(el('h3', '', 'مصمم البطاقات الدعوية'));

    const selectItem = el('select', 'select');
    verified.forEach((v) => {
      const opt = el('option', '', (CATEGORY_LABELS[v.category] || v.category) + ' — ' + v.title);
      opt.value = v.id;
      selectItem.appendChild(opt);
    });
    if (cardDesignerSelectedId && verified.some((v) => v.id === cardDesignerSelectedId)) {
      selectItem.value = cardDesignerSelectedId;
    }

    const selectTemplate = el('select', 'select');
    [
      ['emerald_classic', 'الزمردي الكلاسيكي'],
      ['royal_gold', 'الذهبي الملكي'],
      ['night_serenity', 'سكينة الليل'],
      ['minimal_parchment', 'الرقّ الهادئ']
    ].forEach(([val, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = val;
      selectTemplate.appendChild(opt);
    });

    const selectRatio = el('select', 'select');
    [
      ['1:1', 'مربع 1080×1080 (1:1)'],
      ['4:5', 'عمودي 1080×1350 (4:5)'],
      ['9:16', 'قصة 1080×1920 (9:16)']
    ].forEach(([val, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = val;
      selectRatio.appendChild(opt);
    });

    const fontSlider = document.createElement('input');
    fontSlider.type = 'range';
    fontSlider.min = '0.75';
    fontSlider.max = '1.25';
    fontSlider.step = '0.05';
    fontSlider.value = '1';

    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace;
    const footerInput = el('input', 'input');
    footerInput.value =
      activeWs.show_deceased_field && activeWs.deceased_name
        ? 'صدقة جارية على روح ' + activeWs.deceased_name + ' — ' + activeWs.name
        : activeWs.name || 'ATHAR AI2 | منصة — أثر';

    const btnRow = el('div', 'btn-row');
    const dlBtn = el('button', 'btn btn-primary', 'تنزيل PNG');
    dlBtn.type = 'button';
    const saveCardBtn = el('button', 'btn btn-amber', 'حفظ البطاقة للنشر');
    saveCardBtn.type = 'button';
    btnRow.append(dlBtn, saveCardBtn);

    ctrl.append(
      el('label', 'field-label', 'النص الموثق'),
      selectItem,
      el('label', 'field-label', 'القالب'),
      selectTemplate,
      el('label', 'field-label', 'الأبعاد'),
      selectRatio,
      el('label', 'field-label', 'حجم الخط'),
      fontSlider,
      el('label', 'field-label', 'التذييل'),
      footerInput,
      btnRow
    );

    const previewCard = el('div', 'card card-gold form-stack');
    previewCard.appendChild(el('h3', '', 'معاينة البطاقة'));
    const canvas = el('canvas', 'card-preview');
    previewCard.appendChild(canvas);

    function redraw() {
      const item = verified.find((x) => x.id === selectItem.value) || verified[0];
      if (!item) return;
      window.AtharCardDesigner.render(canvas, {
        template: selectTemplate.value,
        aspectRatio: selectRatio.value,
        fontScale: Number(fontSlider.value) || 1,
        categoryLabel: CATEGORY_LABELS[item.category] || item.category,
        bodyText: item.body_text,
        sourceReference: item.source_reference,
        footerText: footerInput.value
      });
    }

    selectItem.addEventListener('change', redraw);
    selectTemplate.addEventListener('change', redraw);
    selectRatio.addEventListener('change', redraw);
    fontSlider.addEventListener('input', redraw);
    footerInput.addEventListener('input', redraw);

    dlBtn.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = 'athar-ai2-card.png';
      a.click();
    });

    saveCardBtn.addEventListener('click', async () => {
      if (!window.AtharApi.hasLiveSession()) {
        showToast('سجّل الدخول على الخادم السحابي لحفظ التصميم وإرفاقه بالجدولة', true);
        return;
      }
      saveCardBtn.disabled = true;
      try {
        await window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/cards', {
          method: 'POST',
          body: JSON.stringify({
            content_id: selectItem.value,
            template_name: selectTemplate.value,
            aspect_ratio: selectRatio.value,
            custom_footer: footerInput.value.trim(),
            rendered_image_url: canvas.toDataURL('image/png')
          })
        });
        showToast('تم حفظ تصميم البطاقة بنجاح ويمكن إرفاقه في «الصفحات والجدولة»');
      } catch (err) {
        showToast(err.message || 'تعذر حفظ البطاقة', true);
      } finally {
        saveCardBtn.disabled = false;
      }
    });

    grid.append(ctrl, previewCard);
    viewport.replaceChildren(grid);
    redraw();
  }

  // --- 5. Social Pages & Automated Scheduler (Asia/Aden +03:00 exact handling) ---
  async function renderScheduler() {
    stopSchedulerPolling();
    const demo = window.AtharApi.demoState;
    const isLive = window.AtharApi.hasLiveSession();
    let accRes = { accounts: [] };
    let schedRes = { schedules: [] };
    let contentRes = { items: [] };
    let cardsRes = { cards: [] };
    let dashRes = { workspace: demo.workspace };

    if (isLive) {
      const settled = await Promise.allSettled([
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/schedules'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/content'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/dashboard'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/cards')
      ]);

      accRes = settled[0].status === 'fulfilled' ? settled[0].value : { accounts: [] };
      schedRes = settled[1].status === 'fulfilled' ? settled[1].value : { schedules: [] };
      contentRes = settled[2].status === 'fulfilled' ? settled[2].value : { items: [] };
      dashRes = settled[3].status === 'fulfilled' ? settled[3].value : { workspace: demo.workspace };
      cardsRes = settled[4].status === 'fulfilled' ? settled[4].value : { cards: [] };

      if (settled[0].status === 'rejected') {
        showToast((settled[0].reason && settled[0].reason.message) || 'تعذر تحميل الصفحات من الخادم', true);
        syncAuthUI();
      }
    } else {
      accRes = { accounts: demo.accounts };
      schedRes = { schedules: demo.schedules };
      contentRes = { items: demo.items };
      cardsRes = { cards: [] };
      dashRes = { workspace: workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace };
    }

    let accounts = accRes.accounts || [];
    let schedules = schedRes.schedules || [];
    const allItems = contentRes.items || [];
    const verifiedItems = allItems.filter((i) => i.verification_status === 'verified');
    const savedCards = cardsRes.cards || [];
    const wsMeta = (dashRes && dashRes.workspace) || workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace;
    const wsTimezone = wsMeta.timezone || 'Asia/Aden';
    const wsEngineStatus = wsMeta.engine_status || 'running';
    const wsDailyLimit = wsMeta.daily_post_limit || 6;

    const wrap = el('div', 'form-stack');

    // 0. Engine & Timezone Status Bar
    const engineCard = el('section', 'card card-gold form-stack');
    const engineBar = el('div', 'engine-bar');
    const engineInfo = el('div', 'form-stack');
    engineInfo.style.gap = '4px';
    engineInfo.appendChild(
      el('h3', '', 'محرك النشر الآلي — ' + (ENGINE_LABELS[wsEngineStatus] || wsEngineStatus))
    );
    engineInfo.appendChild(
      el(
        'p',
        'meta-text',
        'التوقيت المعتمد: ' +
          wsTimezone +
          ' (+03:00) · الحد اليومي: ' +
          wsDailyLimit +
          ' منشورات · النصوص الموثقة الجاهزة: ' +
          verifiedItems.length
      )
    );

    const engineControls = el('div', 'engine-inline-grid');
    const toggleEngineBtn = el(
      'button',
      wsEngineStatus === 'running' ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm',
      wsEngineStatus === 'running' ? 'إيقاف مؤقت' : 'تشغيل المحرك'
    );
    toggleEngineBtn.type = 'button';
    toggleEngineBtn.addEventListener('click', async () => {
      const action = wsEngineStatus === 'running' ? 'pause' : 'start';
      if (!window.AtharApi.hasLiveSession()) {
        demo.workspace.engine_status = action === 'start' ? 'running' : 'paused';
        renderScheduler();
        return;
      }
      toggleEngineBtn.disabled = true;
      try {
        const res = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/engine/' + action,
          { method: 'POST' }
        );
        showToast(res.message || 'تم تحديث حالة المحرك');
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر تحديث حالة المحرك', true);
      } finally {
        toggleEngineBtn.disabled = false;
      }
    });

    const processDueBtn = el('button', 'btn btn-amber btn-sm', 'فحص وتشغيل المستحقات الآن');
    processDueBtn.type = 'button';
    processDueBtn.addEventListener('click', async () => {
      if (!window.AtharApi.hasLiveSession()) {
        showToast('يرجى تسجيل الدخول على الخادم السحابي لتشغيل النشر التلقائي');
        return;
      }
      processDueBtn.disabled = true;
      try {
        const res = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/process-due',
          { method: 'POST' }
        );
        showToast(res.message || 'تم فحص الجداول المستحقة');
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر تشغيل المهام المستحقة', true);
      } finally {
        processDueBtn.disabled = false;
      }
    });

    engineControls.append(toggleEngineBtn, processDueBtn);
    engineBar.append(engineInfo, engineControls);
    engineCard.appendChild(engineBar);
    wrap.appendChild(engineCard);

    // 1. Top Grid: Connect/Edit Page + Direct Test Post
    const topGrid = el('div', 'split-grid');

    // 1A. Connect / Edit Page Form (100% clean, zero pre-filled personal IDs/tokens)
    const formCard = el('section', 'card card-emerald form-stack');
    const formHead = el('div', 'modal-head');
    formHead.style.marginBottom = '0';
    const formTitle = el(
      'h3',
      '',
      schedulerEditPageId ? 'تعديل بيانات الصفحة والرمز' : 'ربط وحفظ صفحة فيسبوك (Meta)'
    );
    const cancelEditBtn = el(
      'button',
      'btn btn-secondary btn-sm' + (schedulerEditPageId ? '' : ' hidden'),
      'إلغاء التعديل'
    );
    cancelEditBtn.type = 'button';
    formHead.append(formTitle, cancelEditBtn);
    formCard.appendChild(formHead);
    formCard.appendChild(
      el(
        'p',
        'meta-text',
        'أدخل معرّف صفحتك الرقمي (Page ID) ورمز الوصول الممدد (Extended Page Access Token). يُشفر الرمز على الخادم ولا يُعرض كاملاً بعد الحفظ.'
      )
    );

    const connectForm = el('form', 'form-stack');
    connectForm.id = 'connect-page-form';
    connectForm.noValidate = true;

    const row1 = el('div', 'field-grid-2');
    const platWrap = el('div', 'form-stack');
    platWrap.style.gap = '6px';
    platWrap.appendChild(el('label', 'field-label', 'المنصة'));
    const platformSelect = el('select', 'select');
    [
      ['facebook', 'فيسبوك (Facebook)'],
      ['instagram', 'إنستغرام (Instagram)']
    ].forEach(([val, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = val;
      platformSelect.appendChild(opt);
    });
    platWrap.appendChild(platformSelect);

    const pidWrap = el('div', 'form-stack');
    pidWrap.style.gap = '6px';
    pidWrap.appendChild(el('label', 'field-label', 'معرّف الصفحة الرقمي (Page ID)'));
    const pageIdInput = el('input', 'input ltr mono');
    pageIdInput.id = 'connect-page-id-input';
    pageIdInput.type = 'text';
    pageIdInput.inputMode = 'numeric';
    pageIdInput.autocomplete = 'off';
    pageIdInput.placeholder = 'أدخل معرّف الصفحة الرقمي (أرقام فقط)';
    pidWrap.appendChild(pageIdInput);

    row1.append(platWrap, pidWrap);

    const nameWrap = el('div', 'form-stack');
    nameWrap.style.gap = '6px';
    nameWrap.appendChild(el('label', 'field-label', 'اسم الصفحة (اختياري)'));
    const pageNameInput = el('input', 'input');
    pageNameInput.id = 'connect-page-name-input';
    pageNameInput.type = 'text';
    pageNameInput.autocomplete = 'off';
    pageNameInput.placeholder = 'مثال: اسم صفحتك العامة على فيسبوك';
    nameWrap.appendChild(pageNameInput);

    const tokenWrap = el('div', 'form-stack');
    tokenWrap.style.gap = '6px';
    tokenWrap.appendChild(el('label', 'field-label', 'رمز الوصول الممدد (Extended Page Access Token)'));
    const tokenGroup = el('div', 'input-group');
    const tokenInput = el('input', 'input ltr mono');
    tokenInput.id = 'connect-page-token-input';
    tokenInput.type = 'password';
    tokenInput.autocomplete = 'off';
    tokenInput.placeholder = 'EAA... (رمز الوصول الممدد الدائم للصفحة)';
    const toggleTokenBtn = el('button', 'btn btn-secondary btn-sm', 'إظهار');
    toggleTokenBtn.type = 'button';
    toggleTokenBtn.addEventListener('click', () => {
      const isHidden = tokenInput.type === 'password';
      tokenInput.type = isHidden ? 'text' : 'password';
      toggleTokenBtn.textContent = isHidden ? 'إخفاء' : 'إظهار';
    });
    tokenGroup.append(tokenInput, toggleTokenBtn);
    tokenWrap.appendChild(tokenGroup);

    const connectStatusBox = el('div', 'connect-status-box hidden');
    const savePageBtn = el('button', 'btn btn-primary btn-connect-submit', 'ربط وحفظ الصفحة');
    savePageBtn.type = 'submit';

    connectForm.append(row1, nameWrap, tokenWrap, connectStatusBox, savePageBtn);

    function setConnectFormStatus(msg, isError) {
      if (!msg) {
        connectStatusBox.textContent = '';
        connectStatusBox.className = 'connect-status-box hidden';
        return;
      }
      connectStatusBox.textContent = msg;
      connectStatusBox.className = 'connect-status-box ' + (isError ? 'is-error' : 'is-success');
    }

    function applyAccountToEditForm(acc) {
      schedulerEditPageId = acc ? acc.id || acc.page_id : null;
      if (acc) {
        formTitle.textContent = 'تعديل بيانات الصفحة والرمز';
        cancelEditBtn.classList.remove('hidden');
        platformSelect.value = acc.platform || 'facebook';
        pageIdInput.value = acc.page_id || '';
        pageNameInput.value = acc.page_name || '';
        tokenInput.value = '';
        setConnectFormStatus('', false);
      } else {
        formTitle.textContent = 'ربط وحفظ صفحة فيسبوك (Meta)';
        cancelEditBtn.classList.add('hidden');
        pageIdInput.value = '';
        pageNameInput.value = '';
        tokenInput.value = '';
      }
    }

    cancelEditBtn.addEventListener('click', () => {
      applyAccountToEditForm(null);
      setConnectFormStatus('', false);
    });

    if (schedulerEditPageId) {
      const targetAcc = accounts.find((a) => a.id === schedulerEditPageId || a.page_id === schedulerEditPageId);
      if (targetAcc) applyAccountToEditForm(targetAcc);
    }

    // 1B. Direct Test Post Panel
    const testCard = el('section', 'card card-gold form-stack');
    testCard.appendChild(el('h3', '', 'اختبار منشور تجريبي مباشر'));
    testCard.appendChild(
      el(
        'p',
        'meta-text',
        'يرسل طلباً فورياً لاختبار النشر على صفحتك وعرض رمز الاستجابة ومعرّف المنشور (post_id).'
      )
    );

    const testAccountSelect = el('select', 'select');
    const testMessageInput = el('textarea', 'textarea');
    testMessageInput.rows = 3;
    testMessageInput.value = 'رسالة اختبار النشر الآلي عبر منصة ATHAR AI2 | أثر';
    const runTestPostBtn = el('button', 'btn btn-amber', 'اختبار منشور تجريبي مباشر');
    runTestPostBtn.type = 'button';
    const testResultContainer = el('div', 'form-stack');

    function renderTestResultBox() {
      testResultContainer.replaceChildren();
      if (!schedulerTestResult) return;
      const box = el('div', 'response-box ' + (schedulerTestResult.ok ? 'is-success' : 'is-error'));
      const modeDesc =
        schedulerTestResult.mode === 'simulation'
          ? 'وضع المحاكاة'
          : schedulerTestResult.mode === 'live_meta'
            ? 'نشر فعلي عبر Meta Graph API'
            : 'معاينة محلية';
      box.appendChild(
        el(
          'strong',
          '',
          'حالة الطلب: ' +
            (schedulerTestResult.ok ? 'نجاح' : 'خطأ') +
            ' (رمز الاستجابة: ' +
            (schedulerTestResult.status_code || (schedulerTestResult.ok ? 200 : 400)) +
            ') · ' +
            modeDesc
        )
      );
      box.appendChild(el('div', '', 'رسالة الخادم: ' + schedulerTestResult.message));
      if (schedulerTestResult.post_id) {
        box.appendChild(el('div', 'mono', 'معرّف المنشور (post_id): ' + schedulerTestResult.post_id));
      }
      testResultContainer.appendChild(box);
    }

    async function executeDirectTestPost(targetAccountId) {
      const cleanMsg = testMessageInput.value.trim() || 'منشور اختبار عبر منصة أثر';
      const draftPageId = window.AtharApi.normalizePageIdInput(pageIdInput.value);
      const draftToken = window.AtharApi.normalizeTokenInput(tokenInput.value);
      const useDraft = targetAccountId === '__draft__' || !targetAccountId;
      const selectedAcc = !useDraft ? accounts.find((a) => a.id === targetAccountId) : null;

      if (useDraft && (!draftPageId || !draftToken)) {
        schedulerTestResult = {
          ok: false,
          status_code: 400,
          mode: 'validation',
          post_id: '',
          message: 'يرجى اختيار صفحة محفوظة أو إدخال معرّف الصفحة ورمز الوصول في النموذج المجاور أولاً.'
        };
        renderTestResultBox();
        return;
      }

      runTestPostBtn.disabled = true;
      runTestPostBtn.textContent = 'جاري إرسال الاختبار...';
      try {
        if (!window.AtharApi.hasLiveSession()) {
          schedulerTestResult = {
            ok: false,
            status_code: 401,
            mode: 'local',
            post_id: '',
            message: 'يرجى الاتصال بالخادم السحابي وتسجيل الدخول أولاً لإرسال المنشور الفعلي.'
          };
          renderTestResultBox();
          return;
        }

        const payload = {
          message: cleanMsg,
          platform: selectedAcc ? selectedAcc.platform : platformSelect.value || 'facebook'
        };
        if (selectedAcc) {
          payload.account_id = selectedAcc.id;
          payload.page_id = selectedAcc.page_id;
        } else {
          payload.page_id = draftPageId;
          payload.access_token = draftToken;
        }

        const res = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts/test-post',
          {
            method: 'POST',
            body: JSON.stringify(payload)
          }
        );
        schedulerTestResult = {
          ok: Boolean(res.ok),
          status_code: res.status_code || (res.ok ? 200 : 400),
          mode: res.mode || 'live_meta',
          post_id: res.post_id || '',
          message: res.message || (res.ok ? 'تم تنفيذ الاختبار بنجاح' : 'فشل الاختبار')
        };
      } catch (err) {
        schedulerTestResult = {
          ok: false,
          status_code: 400,
          mode: 'error',
          post_id: '',
          message: err.message || 'حدث خطأ أثناء تنفيذ المنشور التجريبي'
        };
      } finally {
        runTestPostBtn.disabled = false;
        runTestPostBtn.textContent = 'اختبار منشور تجريبي مباشر';
        renderTestResultBox();
      }
    }

    runTestPostBtn.addEventListener('click', () => executeDirectTestPost(testAccountSelect.value));
    testCard.append(
      el('label', 'field-label', 'الصفحة المستهدفة للاختبار'),
      testAccountSelect,
      el('label', 'field-label', 'نص المنشور التجريبي'),
      testMessageInput,
      runTestPostBtn,
      testResultContainer
    );
    renderTestResultBox();

    formCard.appendChild(connectForm);
    topGrid.append(formCard, testCard);
    wrap.appendChild(topGrid);

    // 2. Connected Pages List
    const accCard = el('section', 'card card-emerald form-stack');
    const sPageSelect = el('select', 'select');

    function renderConnectedPagesSection() {
      accCard.replaceChildren();
      accCard.appendChild(el('h3', '', 'الصفحات المرتبطة (' + accounts.length + ')'));

      if (accounts.length === 0) {
        accCard.appendChild(
          el('p', 'meta-text', 'لا توجد صفحات مرتبطة حالياً. أدخل معرّف صفحتك ورمز الوصول الممدد من النموذج أعلاه.')
        );
        return;
      }

      const accList = el('div', 'account-list');
      accounts.forEach((acc) => {
        const isSim = window.AtharApi.isSimulationAccount(acc);
        const isPendingToken = acc.connection_status !== 'connected';
        const card = el('div', 'account-card');

        const head = el('div', 'account-card-head');
        const info = el('div', 'form-stack');
        info.style.gap = '4px';
        info.appendChild(el('h4', 'account-title', acc.page_name || 'صفحة ' + acc.page_id));
        info.appendChild(
          el(
            'div',
            'meta-text mono',
            (acc.platform || 'facebook') +
              ' · Page ID: ' +
              acc.page_id +
              ' · الرمز: ' +
              (acc.token_hint || 'EAA••••')
          )
        );

        const stateLabel = el(
          'span',
          isSim || isPendingToken ? 'mode-mock' : 'mode-real',
          isSim
            ? 'وضع المحاكاة (MOCK)'
            : isPendingToken
              ? 'بانتظار تحديث الرمز'
              : 'مرتبط حقيقي · جاهز للنشر'
        );

        head.append(info, stateLabel);
        card.appendChild(head);

        const actions = el('div', 'btn-row');
        const directTestBtn = el('button', 'btn btn-primary btn-sm', 'اختبار منشور تجريبي مباشر');
        directTestBtn.type = 'button';
        directTestBtn.addEventListener('click', () => executeDirectTestPost(acc.id));

        const editBtn = el('button', 'btn btn-secondary btn-sm', 'تعديل الرمز/المعرّف');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => {
          applyAccountToEditForm(acc);
          formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          tokenInput.focus();
        });

        const deleteBtn = el('button', 'btn btn-danger btn-sm', 'حذف');
        deleteBtn.type = 'button';
        deleteBtn.addEventListener('click', async () => {
          deleteBtn.disabled = true;
          try {
            if (window.AtharApi.hasLiveSession()) {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts/' + acc.id,
                { method: 'DELETE' }
              );
            }
            accounts = accounts.filter((a) => a.id !== acc.id);
            demo.accounts = accounts;
            showToast('تم حذف الصفحة وفصلها بنجاح');
            renderConnectedPagesSection();
            syncAccountDropdowns();
          } catch (err) {
            showToast(err.message || 'تعذر حذف الصفحة', true);
          } finally {
            deleteBtn.disabled = false;
          }
        });

        actions.append(directTestBtn, editBtn, deleteBtn);
        card.appendChild(actions);
        accList.appendChild(card);
      });
      accCard.appendChild(accList);
    }

    function syncAccountDropdowns() {
      const prevTestVal = testAccountSelect.value;
      testAccountSelect.replaceChildren();
      accounts.forEach((acc) => {
        const opt = el('option', '', (acc.page_name || acc.page_id) + ' (' + acc.page_id + ')');
        opt.value = acc.id;
        testAccountSelect.appendChild(opt);
      });
      const draftOpt = el('option', '', 'استخدام المعرّف والرمز المدخلين في النموذج');
      draftOpt.value = '__draft__';
      testAccountSelect.appendChild(draftOpt);
      if (accounts.some((a) => a.id === prevTestVal)) testAccountSelect.value = prevTestVal;

      const prevSchedVal = sPageSelect.value;
      sPageSelect.replaceChildren();
      if (accounts.length === 0) {
        const opt = el('option', '', 'يرجى ربط صفحة فيسبوك أولاً');
        opt.value = '';
        sPageSelect.appendChild(opt);
      } else {
        accounts.forEach((acc) => {
          const opt = el('option', '', (acc.page_name || acc.page_id) + ' (' + acc.page_id + ')');
          opt.value = acc.id;
          sPageSelect.appendChild(opt);
        });
        if (accounts.some((a) => a.id === prevSchedVal)) {
          sPageSelect.value = prevSchedVal;
        }
      }
    }

    renderConnectedPagesSection();
    syncAccountDropdowns();
    wrap.appendChild(accCard);

    connectForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const cleanPageId = window.AtharApi.normalizePageIdInput(pageIdInput.value);
      const cleanPageName = pageNameInput.value.trim() || 'صفحة ' + cleanPageId;
      const cleanToken = window.AtharApi.normalizeTokenInput(tokenInput.value);
      const cleanPlatform = platformSelect.value === 'instagram' ? 'instagram' : 'facebook';

      pageIdInput.value = cleanPageId;
      tokenInput.value = cleanToken;

      if (!/^\d{5,32}$/.test(cleanPageId)) {
        const msg = 'يرجى إدخال معرّف الصفحة الرقمي الصحيح (أرقام فقط)';
        setConnectFormStatus(msg, true);
        showToast(msg, true);
        pageIdInput.focus();
        return;
      }
      if (!cleanToken || cleanToken.length < 8) {
        const msg = 'يرجى إدخال رمز الوصول الممدد (Extended Page Access Token) غير فارغ';
        setConnectFormStatus(msg, true);
        showToast(msg, true);
        tokenInput.focus();
        return;
      }

      setConnectFormStatus('', false);
      savePageBtn.disabled = true;
      savePageBtn.textContent = 'جاري الربط والحفظ...';

      try {
        if (!window.AtharApi.hasLiveSession()) {
          const hint = window.AtharApi.maskTokenHint(cleanToken);
          const localAcc = {
            id: schedulerEditPageId || 'acc-' + Date.now(),
            platform: cleanPlatform,
            page_id: cleanPageId,
            page_name: cleanPageName,
            token_hint: hint,
            is_simulation: window.AtharApi.isSimulationToken(cleanToken),
            connection_status: 'connected'
          };
          accounts = [localAcc, ...accounts.filter((a) => a.id !== localAcc.id && a.page_id !== cleanPageId)];
          demo.accounts = accounts;
          applyAccountToEditForm(null);
          renderConnectedPagesSection();
          syncAccountDropdowns();
          setConnectFormStatus('تم حفظ الصفحة محلياً (' + hint + ') — سجّل الدخول للحفظ السحابي الدائم', false);
          showToast('تم حفظ بيانات الصفحة محلياً');
          return;
        }

        const payload = {
          platform: cleanPlatform,
          page_id: cleanPageId,
          page_name: cleanPageName,
          access_token: cleanToken
        };
        if (schedulerEditPageId) payload.account_id = schedulerEditPageId;

        const res = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts',
          {
            method: 'POST',
            body: JSON.stringify(payload)
          }
        );

        const savedAcc = res.account;
        accounts = [
          savedAcc,
          ...accounts.filter((a) => a.id !== savedAcc.id && !(a.page_id === savedAcc.page_id && a.platform === savedAcc.platform))
        ];
        applyAccountToEditForm(null);
        renderConnectedPagesSection();
        syncAccountDropdowns();
        testAccountSelect.value = savedAcc.id;
        sPageSelect.value = savedAcc.id;

        const okMsg = 'تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية';
        setConnectFormStatus(okMsg + ' (' + savedAcc.token_hint + ')', false);
        showToast(okMsg);
      } catch (err) {
        const errMsg = (err && err.message) || 'تعذر ربط وحفظ الصفحة';
        setConnectFormStatus(errMsg, true);
        showToast(errMsg, true);
      } finally {
        savePageBtn.disabled = false;
        savePageBtn.textContent = 'ربط وحفظ الصفحة';
      }
    });

    // 3. Create / Update Automated Schedule Form (Asia/Aden +03:00 exact handling)
    const schedFormCard = el('section', 'card card-gold form-stack');
    const schedFormHead = el('div', 'modal-head');
    schedFormHead.style.marginBottom = '0';
    schedFormHead.appendChild(
      el(
        'h3',
        '',
        schedulerEditScheduleId ? 'تحديث مهمة الجدولة الآلية' : 'إنشاء قاعدة جدولة جديدة للنشر الآلي'
      )
    );
    if (schedulerEditScheduleId) {
      const cancelSchedEditBtn = el('button', 'btn btn-secondary btn-sm', 'إلغاء التعديل');
      cancelSchedEditBtn.type = 'button';
      cancelSchedEditBtn.addEventListener('click', () => {
        schedulerEditScheduleId = null;
        renderScheduler();
      });
      schedFormHead.appendChild(cancelSchedEditBtn);
    }
    schedFormCard.appendChild(schedFormHead);
    schedFormCard.appendChild(
      el(
        'p',
        'meta-text',
        'يُسمح بالجدولة للنصوص المعتمدة شرعياً فقط (موثق)، وتُحسب وتُعرض جميع الأوقات بتوقيت ' + wsTimezone + ' (+03:00).'
      )
    );

    if (verifiedItems.length === 0) {
      schedFormCard.appendChild(
        el(
          'div',
          'alert-warning',
          'تنبيه: لا يوجد نص معتمد (موثق) في مكتبة المحتوى حالياً. يرجى اعتماد نص واحد على الأقل لتفعيل الجدولة والنشر.'
        )
      );
    }

    const schedForm = el('form', 'form-stack');
    const schedGrid = el('div', 'field-grid-2');

    const sPageWrap = el('div', 'form-stack');
    sPageWrap.style.gap = '6px';
    sPageWrap.appendChild(el('label', 'field-label', 'الصفحة المستهدفة'));
    sPageWrap.appendChild(sPageSelect);

    const sContentWrap = el('div', 'form-stack');
    sContentWrap.style.gap = '6px';
    sContentWrap.appendChild(el('label', 'field-label', 'المحتوى الموثق (' + verifiedItems.length + ' متاح)'));
    const sContentSelect = el('select', 'select');
    const smartOpt = el('option', '', 'اختيار ذكي تلقائي (الأقل نشراً من النصوص الموثقة)');
    smartOpt.value = '';
    sContentSelect.appendChild(smartOpt);
    verifiedItems.forEach((item) => {
      const opt = el('option', '', '[' + (CATEGORY_LABELS[item.category] || item.category) + '] ' + item.title);
      opt.value = item.id;
      sContentSelect.appendChild(opt);
    });
    sContentWrap.appendChild(sContentSelect);

    const sRecWrap = el('div', 'form-stack');
    sRecWrap.style.gap = '6px';
    sRecWrap.appendChild(el('label', 'field-label', 'نمط التكرار'));
    const sRecSelect = el('select', 'select');
    [
      ['once', 'مرة واحدة (once)'],
      ['daily', 'نشر يومي (daily)'],
      ['morning_adhkar', 'أذكار الصباح - يومي'],
      ['evening_adhkar', 'أذكار المساء - يومي'],
      ['fajr_adhkar', 'أذكار الفجر - يومي'],
      ['weekly', 'نشر أسبوعي (weekly)'],
      ['friday_special', 'سنن يوم الجمعة - أسبوعي']
    ].forEach(([val, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = val;
      sRecSelect.appendChild(opt);
    });
    sRecSelect.value = 'daily';
    sRecWrap.appendChild(sRecSelect);

    const sTimeWrap = el('div', 'form-stack');
    sTimeWrap.style.gap = '6px';
    sTimeWrap.appendChild(el('label', 'field-label', 'وقت التنفيذ بتوقيت ' + wsTimezone + ' (+03:00)'));
    const sTimeInput = el('input', 'input ltr mono');
    sTimeInput.type = 'datetime-local';
    // Default: current Asia/Aden (+03:00) time + 5 minutes
    sTimeInput.value = window.AtharApi.utcIsoToAdenInput(null, wsTimezone);
    sTimeWrap.appendChild(sTimeInput);

    schedGrid.append(sPageWrap, sContentWrap, sRecWrap, sTimeWrap);
    schedForm.appendChild(schedGrid);

    let sCardSelect = null;
    if (savedCards.length > 0) {
      sCardSelect = el('select', 'select');
      sCardSelect.appendChild(el('option', '', 'نشر نصي بدون صورة مرفقة')).value = '';
      savedCards.forEach((c) => {
        const opt = el('option', '', (c.template_name || 'بطاقة') + ' (' + (c.aspect_ratio || '1:1') + ')');
        opt.value = c.id;
        sCardSelect.appendChild(opt);
      });
      schedForm.append(el('label', 'field-label', 'إرفاق بطاقة مصممة (اختياري)'), sCardSelect);
    }

    if (schedulerEditScheduleId) {
      const targetSched = schedules.find((s) => s.id === schedulerEditScheduleId);
      if (targetSched) {
        if (targetSched.social_account_id) sPageSelect.value = targetSched.social_account_id;
        sContentSelect.value = targetSched.content_id || '';
        sRecSelect.value = targetSched.recurrence_rule || 'daily';
        // Convert UTC from server to Asia/Aden (+03:00) ONCE without double offset
        sTimeInput.value = window.AtharApi.utcIsoToAdenInput(targetSched.scheduled_for, wsTimezone);
        if (sCardSelect && targetSched.card_design_id) sCardSelect.value = targetSched.card_design_id;
      }
    }

    const schedBtnRow = el('div', 'btn-row');
    const saveSchedBtn = el(
      'button',
      'btn btn-secondary',
      schedulerEditScheduleId ? 'حفظ تعديلات الجدولة' : 'حفظ الجدولة في الخادم'
    );
    saveSchedBtn.type = 'button';

    const publishNowBtn = el('button', 'btn btn-primary', 'نشر فوري الآن');
    publishNowBtn.type = 'button';
    if (schedulerEditScheduleId) publishNowBtn.classList.add('hidden');

    async function submitSchedule(publishNow) {
      const targetSocialId = sPageSelect.value;
      if (!targetSocialId) {
        showToast('يرجى ربط واختيار صفحة مستهدفة أولاً', true);
        return;
      }
      if (verifiedItems.length === 0) {
        showToast('لا يوجد محتوى موثق متاح للنشر حالياً', true);
        return;
      }
      // Send explicit ISO 8601 with +03:00 offset so server converts to UTC cleanly once
      const explicitIso = window.AtharApi.adenInputToExplicitIso(sTimeInput.value, wsTimezone);
      const cardId = sCardSelect && sCardSelect.value ? sCardSelect.value : null;

      saveSchedBtn.disabled = true;
      publishNowBtn.disabled = true;
      try {
        if (!window.AtharApi.hasLiveSession()) {
          showToast('يرجى تسجيل الدخول على الخادم السحابي لحفظ وتنفيذ الجدولة', true);
          return;
        }
        if (schedulerEditScheduleId && !publishNow) {
          await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + schedulerEditScheduleId,
            {
              method: 'PATCH',
              body: JSON.stringify({
                content_id: sContentSelect.value || null,
                social_account_id: targetSocialId,
                card_design_id: cardId,
                scheduled_for: explicitIso,
                recurrence_rule: sRecSelect.value,
                status: 'pending'
              })
            }
          );
          schedulerEditScheduleId = null;
          showToast('تم تحديث مهمة الجدولة بتوقيت ' + wsTimezone + ' بنجاح');
        } else {
          const res = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/schedules',
            {
              method: 'POST',
              body: JSON.stringify({
                content_id: sContentSelect.value || null,
                social_account_id: targetSocialId,
                card_design_id: cardId,
                scheduled_for: explicitIso,
                recurrence_rule: sRecSelect.value,
                publish_now: publishNow
              })
            }
          );
          if (publishNow && res.execution) {
            showToast(res.execution.message, !res.execution.success);
          } else {
            showToast('تمت جدولة المنشور بتوقيت ' + wsTimezone + ' بنجاح');
          }
        }
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر حفظ مهمة الجدولة', true);
      } finally {
        saveSchedBtn.disabled = false;
        publishNowBtn.disabled = false;
      }
    }

    saveSchedBtn.addEventListener('click', () => submitSchedule(false));
    publishNowBtn.addEventListener('click', () => submitSchedule(true));
    schedBtnRow.append(saveSchedBtn, publishNowBtn);
    schedForm.appendChild(schedBtnRow);
    schedFormCard.appendChild(schedForm);
    wrap.appendChild(schedFormCard);

    // 4. Automated Publishing Queue Table
    const queueCard = el('section', 'card form-stack');
    queueCard.appendChild(el('h3', '', 'طابور النشر الآلي (' + schedules.length + ')'));

    if (schedules.length === 0) {
      queueCard.appendChild(el('p', 'meta-text', 'لا توجد مهام مجدولة حالياً.'));
    } else {
      const tw = el('div', 'table-wrap');
      const table = el('table', 'table');
      table.innerHTML =
        '<thead><tr><th>المحتوى</th><th>الصفحة</th><th>التكرار</th><th>موعد التنفيذ (' +
        wsTimezone +
        ')</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody></tbody>';
      const tbody = table.querySelector('tbody');

      schedules.forEach((s) => {
        const tr = document.createElement('tr');
        tr.append(
          el('td', '', s.content_title || 'اختيار ذكي تلقائي (من الموثق)'),
          el('td', '', (s.page_name || 'صفحة') + (s.page_id ? ' (' + s.page_id + ')' : '')),
          el('td', '', RECURRENCE_LABELS[s.recurrence_rule] || s.recurrence_rule),
          el('td', '', window.AtharApi.formatAdenDateTime(s.scheduled_for, wsTimezone)),
          el('td', 'sched-status-' + (s.status || 'pending'), SCHED_STATUS_LABELS[s.status] || s.status)
        );

        const tdAct = el('td', '');
        const actRow = el('div', 'btn-row');
        if (s.status !== 'published') {
          const execBtn = el('button', 'btn btn-primary btn-sm', 'تنفيذ الآن');
          execBtn.type = 'button';
          execBtn.addEventListener('click', async () => {
            execBtn.disabled = true;
            try {
              const res = await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + s.id + '/publish-now',
                { method: 'POST' }
              );
              showToast(res.message, !res.success);
              await renderScheduler();
            } catch (err) {
              showToast(err.message || 'تعذر التنفيذ الفوري', true);
            } finally {
              execBtn.disabled = false;
            }
          });

          const editSchedBtn = el('button', 'btn btn-secondary btn-sm', 'تعديل');
          editSchedBtn.type = 'button';
          editSchedBtn.addEventListener('click', () => {
            schedulerEditScheduleId = s.id;
            renderScheduler();
            schedFormCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
          actRow.append(execBtn, editSchedBtn);
        }

        const delSchedBtn = el('button', 'btn btn-danger btn-sm', 'حذف');
        delSchedBtn.type = 'button';
        delSchedBtn.addEventListener('click', async () => {
          delSchedBtn.disabled = true;
          try {
            await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + s.id,
              { method: 'DELETE' }
            );
            if (schedulerEditScheduleId === s.id) schedulerEditScheduleId = null;
            showToast('تم حذف مهمة الجدولة');
            await renderScheduler();
          } catch (err) {
            showToast(err.message || 'تعذر حذف المهمة', true);
          } finally {
            delSchedBtn.disabled = false;
          }
        });
        actRow.appendChild(delSchedBtn);
        tdAct.appendChild(actRow);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });

      tw.appendChild(table);
      queueCard.appendChild(tw);
    }
    wrap.appendChild(queueCard);

    viewport.replaceChildren(wrap);

    // Light auto-refresh every 30s while on Scheduler tab in live mode
    if (isLive) {
      schedulerPollTimer = setInterval(() => {
        if (activeTab === 'scheduler' && !schedulerEditPageId && !schedulerEditScheduleId) {
          renderScheduler();
        }
      }, 30000);
    }
  }

  // --- 6. Analytics & CSV Export ---
  async function renderAnalytics() {
    const demo = window.AtharApi.demoState;
    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace;
    const wsTz = activeWs.timezone || 'Asia/Aden';
    let data;
    try {
      data = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/analytics', {
        logs: demo.logs,
        by_category: [],
        by_verification: []
      });
    } catch (err) {
      showToast(err.message || 'تعذر تحميل التحليلات', true);
      syncAuthUI();
      return;
    }

    const wrap = el('div', 'form-stack');
    const summaryGrid = el('div', 'split-grid');

    const catCard = el('section', 'card card-emerald form-stack');
    catCard.appendChild(el('h3', '', 'توزيع المحتوى حسب التصنيف'));
    const byCat = data.by_category || [];
    if (byCat.length === 0) {
      catCard.appendChild(el('p', 'meta-text', 'لا توجد بيانات تصنيف كافية بعد.'));
    } else {
      byCat.forEach((r) => {
        const row = el('div', 'card-header-row');
        row.append(
          el('span', '', CATEGORY_LABELS[r.category] || r.category),
          el('strong', 'mono', 'المواد: ' + r.total + ' · مرات النشر: ' + (r.total_publishes || 0))
        );
        catCard.appendChild(row);
      });
    }

    const verCard = el('section', 'card card-gold form-stack');
    verCard.appendChild(el('h3', '', 'حالة التدقيق الشرعي في المكتبة'));
    const byVer = data.by_verification || [];
    if (byVer.length === 0) {
      verCard.appendChild(el('p', 'meta-text', 'لا توجد بيانات تدقيق بعد.'));
    } else {
      byVer.forEach((r) => {
        const row = el('div', 'card-header-row');
        row.append(
          el('span', 'status-' + r.verification_status, STATUS_LABELS[r.verification_status] || r.verification_status),
          el('strong', 'mono', r.count)
        );
        verCard.appendChild(row);
      });
    }

    summaryGrid.append(catCard, verCard);
    wrap.appendChild(summaryGrid);

    const logsCard = el('section', 'card form-stack');
    const logsHead = el('div', 'card-header-row');
    logsHead.appendChild(el('h3', '', 'سجل عمليات النشر التفصيلي'));
    const exportBtn = el('button', 'btn btn-primary btn-sm', 'تصدير تقرير CSV');
    exportBtn.type = 'button';
    exportBtn.addEventListener('click', async () => {
      try {
        await window.AtharApi.downloadCsv(
          '/api/v1/workspaces/' + activeWorkspaceId + '/analytics/export.csv',
          'athar-ai2-publish-report.csv'
        );
        showToast('تم تنزيل تقرير النشر CSV بنجاح');
      } catch (err) {
        showToast(err.message || 'تعذر تصدير التقرير', true);
      }
    });
    logsHead.appendChild(exportBtn);
    logsCard.appendChild(logsHead);

    const logs = data.logs || [];
    if (logs.length === 0) {
      logsCard.appendChild(el('p', 'meta-text', 'لا توجد سجلات نشر مسجلة بعد.'));
    } else {
      const tw = el('div', 'table-wrap');
      const table = el('table', 'table');
      table.innerHTML =
        '<thead><tr><th>التاريخ والوقت (' +
        wsTz +
        ')</th><th>المحتوى</th><th>الصفحة</th><th>الحالة</th><th>معرّف المنشور / الخطأ</th></tr></thead><tbody></tbody>';
      const tbody = table.querySelector('tbody');
      logs.forEach((l) => {
        const tr = document.createElement('tr');
        tr.append(
          el('td', '', window.AtharApi.formatAdenDateTime(l.published_at, wsTz)),
          el('td', '', l.content_title || 'محتوى آلي'),
          el('td', '', l.page_name || '—'),
          el('td', l.status === 'success' ? 'status-verified' : 'status-rejected', l.status === 'success' ? 'ناجح' : 'فشل'),
          el('td', 'mono', l.platform_post_id || l.error_message || '—')
        );
        tbody.appendChild(tr);
      });
      tw.appendChild(table);
      logsCard.appendChild(tw);
    }

    wrap.appendChild(logsCard);
    viewport.replaceChildren(wrap);
  }

  // --- 7. Guide ---
  function renderGuide() {
    if (window.AtharGuide && typeof window.AtharGuide.buildGuideView === 'function') {
      const node = window.AtharGuide.buildGuideView({ el, showToast, switchTab });
      viewport.replaceChildren(node);
    } else {
      viewport.replaceChildren(el('div', 'card', 'تعذر تحميل محتوى الدليل.'));
    }
  }

  // --- Global Wiring & Initialization ---
  document.querySelectorAll('#nav-list .nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  wsSelect.addEventListener('change', () => {
    activeWorkspaceId = wsSelect.value;
    window.AtharApi.setActiveWorkspaceId(activeWorkspaceId);
    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
    if (activeWs) syncGetCopyButtons(activeWs.get_copy_url);
    switchTab(activeTab);
  });

  apiInput.value = window.AtharApi.getApiBase();
  saveApiBtn.addEventListener('click', async () => {
    const clean = window.AtharApi.setApiBase(apiInput.value);
    apiInput.value = clean;
    if (!clean) {
      syncAuthUI();
      showToast('تم التحويل إلى وضع العرض المحلي');
      return;
    }
    saveApiBtn.disabled = true;
    saveApiBtn.textContent = 'جاري الفحص...';
    try {
      const health = await window.AtharApi.request('/api/v1/health');
      syncAuthUI();
      showToast('تم الاتصال بالخادم بنجاح (' + (health.database || 'ok') + ')');
    } catch (err) {
      syncAuthUI();
      showToast('تم حفظ الرابط لكن تعذر الوصول للخادم: ' + (err.message || ''), true);
    } finally {
      saveApiBtn.disabled = false;
      saveApiBtn.textContent = 'حفظ الاتصال وفحص الخادم';
    }
  });

  openAuthBtn.addEventListener('click', () => authModal.classList.remove('hidden'));
  closeAuthBtn.addEventListener('click', () => authModal.classList.add('hidden'));
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) authModal.classList.add('hidden');
  });

  logoutBtn.addEventListener('click', () => {
    window.AtharApi.clearSession();
    workspaces = [window.AtharApi.demoState.workspace];
    activeWorkspaceId = window.AtharApi.demoState.workspace.id;
    populateWorkspaces();
    syncAuthUI();
    showToast('تم تسجيل الخروج والعودة لوضع العرض المحلي');
    switchTab('dashboard');
  });

  window.AtharApi.onUnauthorized(() => {
    workspaces = [window.AtharApi.demoState.workspace];
    activeWorkspaceId = window.AtharApi.demoState.workspace.id;
    populateWorkspaces();
    syncAuthUI();
    authModal.classList.remove('hidden');
  });

  async function handleAuthSubmit(isRegister) {
    if (!window.AtharApi.getApiBase()) {
      showToast('أدخل رابط الخادم (API URL) في الشريط الجانبي واحفظ الاتصال أولاً', true);
      apiInput.focus();
      return;
    }
    const email = authEmailInput.value.trim().toLowerCase();
    const password = authPasswordInput.value;
    const fullName = authNameInput.value.trim() || 'مشرف المنصة';
    if (!email || password.length < 6) {
      showToast('يرجى إدخال البريد الإلكتروني وكلمة مرور من 6 أحرف على الأقل', true);
      return;
    }
    try {
      const endpoint = isRegister ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body = isRegister ? { full_name: fullName, email, password } : { email, password };
      const res = await window.AtharApi.request(endpoint, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      window.AtharApi.setSession(res);
      workspaces = Array.isArray(res.workspaces) && res.workspaces.length > 0 ? res.workspaces : [window.AtharApi.demoState.workspace];
      activeWorkspaceId = res.active_workspace_id || workspaces[0].id;
      window.AtharApi.setActiveWorkspaceId(activeWorkspaceId);
      populateWorkspaces();
      syncAuthUI();
      authModal.classList.add('hidden');
      showToast(isRegister ? 'تم إنشاء الحساب وتفعيل مساحتك بنجاح' : 'تم تسجيل الدخول بنجاح');
      await switchTab(activeTab);
    } catch (err) {
      showToast(err.message || 'تعذر إتمام المصادقة', true);
    }
  }

  authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAuthSubmit(false);
  });
  registerSubmitBtn.addEventListener('click', () => handleAuthSubmit(true));

  // Boot Application
  (async function boot() {
    const sess = window.AtharApi.getSession();
    if (window.AtharApi.hasLiveSession() && sess) {
      if (Array.isArray(sess.workspaces) && sess.workspaces.length > 0) {
        workspaces = sess.workspaces;
        activeWorkspaceId = sess.activeWorkspaceId || workspaces[0].id;
      }
      populateWorkspaces();
      syncAuthUI();
      try {
        const meRes = await window.AtharApi.request('/api/v1/auth/me');
        if (Array.isArray(meRes.workspaces) && meRes.workspaces.length > 0) {
          workspaces = meRes.workspaces;
          if (!workspaces.some((w) => w.id === activeWorkspaceId)) {
            activeWorkspaceId = workspaces[0].id;
          }
          window.AtharApi.setSession({
            access_token: sess.token,
            user: meRes.user || sess.user,
            workspaces: workspaces,
            active_workspace_id: activeWorkspaceId
          });
          populateWorkspaces();
        }
      } catch {
        // Handled cleanly if 401 or temporary offline
      }
    } else {
      const savedLocalWs = window.AtharApi.loadWorkspaceBackup(activeWorkspaceId);
      if (savedLocalWs) {
        workspaces = [Object.assign({}, window.AtharApi.demoState.workspace, savedLocalWs)];
      }
      populateWorkspaces();
      syncAuthUI();
    }
    await switchTab(activeTab);
  })();
})();