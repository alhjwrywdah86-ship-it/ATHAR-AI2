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
    fajr_adhkar: 'أذكار الفجر والصباح (يومي)',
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
  const savedTab = sessionStorage.getItem('athar_active_tab');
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
  const authModal = document.getElementById('auth-modal');

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function showToast(msg, isError) {
    toastBox.textContent = msg;
    toastBox.className = isError ? 'toast error' : 'toast';
    setTimeout(() => {
      toastBox.classList.add('hidden');
    }, 4500);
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
        ? 'وضع العرض المحلي (غير مسجل الدخول)'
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
    if (!window.AtharApi.hasLiveSession()) {
      window.AtharApi.saveLocalWorkspaces(workspaces);
    } else {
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

  function openNewWorkspaceModal() {
    const existing = document.getElementById('new-workspace-modal');
    if (existing) existing.remove();

    const backdrop = el('div', 'modal-backdrop');
    backdrop.id = 'new-workspace-modal';
    const card = el('div', 'modal-card');
    card.style.maxWidth = '500px';

    const head = el('div', 'modal-head');
    head.appendChild(el('h3', '', 'إنشاء مساحة صدقة جارية جديدة'));
    const closeBtn = el('button', 'btn btn-secondary btn-sm', 'إغلاق');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => backdrop.remove());
    head.appendChild(closeBtn);
    card.appendChild(head);

    const form = el('form', 'form-stack');
    form.noValidate = true;

    const nameIn = el('input', 'input');
    nameIn.placeholder = 'مثال: صدقة جارية عن والدي رحمه الله';
    nameIn.required = true;

    const decIn = el('input', 'input');
    decIn.placeholder = 'اسم الفقيد / المهدى إليه (اختياري)';

    const noteIn = el('textarea', 'textarea');
    noteIn.rows = 2;
    noteIn.placeholder = 'عبارة الإهداء أو الدعاء...';

    const genBtn = el('button', 'btn btn-secondary btn-sm', 'توليد دعاء تلقائي');
    genBtn.type = 'button';
    genBtn.addEventListener('click', () => {
      const templates = window.AtharApi.generateDedicationTemplates(decIn.value, nameIn.value);
      noteIn.value = templates[0].text;
    });

    const emailIn = el('input', 'input ltr');
    emailIn.type = 'email';
    emailIn.placeholder = 'email@example.com (اختياري للإشعارات والتواصل)';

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

    form.append(
      el('label', 'field-label', 'اسم المساحة / المنصة'),
      nameIn,
      el('label', 'field-label', 'اسم الفقيد / المهدى إليه'),
      decIn,
      el('div', 'dua-generator-bar'),
      noteIn,
      el('label', 'field-label', 'البريد الإلكتروني للتواصل / الإشعارات'),
      emailIn,
      el('label', 'field-label', 'المنطقة الزمنية والحد اليومي للنشر'),
      row,
      saveBtn
    );
    const duaBar = form.querySelector('.dua-generator-bar');
    duaBar.append(el('label', 'field-label', 'عبارة الإهداء / الدعاء'), genBtn);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const wsName = nameIn.value.trim();
      const decName = decIn.value.trim();
      const emailVal = emailIn.value.trim().toLowerCase();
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
      const noteVal = noteIn.value.trim() || window.AtharApi.generateDedicationTemplates(decName, wsName)[0].text;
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
              deceased_name: decName,
              dedication_note: noteVal,
              contact_email: emailVal,
              timezone: tzVal,
              daily_post_limit: limVal
            })
          });
          createdWs = res.workspace;
        } else {
          createdWs = {
            id: 'local-ws-' + Date.now(),
            name: wsName,
            deceased_name: decName,
            dedication_note: noteVal,
            contact_email: emailVal,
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
          scheduled_count: demo.schedules.filter((s) => s.status === 'pending').length,
          published_count: demo.logs.filter((l) => l.status === 'success').length,
          connected_pages: demo.accounts.length,
          published_today: 1,
          daily_post_limit: localEffectiveWs.daily_post_limit || 6
        }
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
        deceased_name: '',
        dedication_note: '',
        contact_email: (session && session.user && session.user.email) || '',
        timezone: 'Asia/Aden',
        engine_status: 'running',
        daily_post_limit: 6
      },
      data.workspace || {}
    );

    const wrap = el('div', 'form-stack');

    // 1. Hero Workspace Summary & Engine Controls
    const hero = el('section', 'card card-emerald form-stack');
    const engineStatus = wsData.engine_status || 'running';
    const modeNote = isLive ? 'متصل بالخادم السحابي' : 'وضع العرض المحلي';

    const heroTopRow = el('div', 'hero-top-row');
    const heroMeta = el(
      'div',
      'meta-text',
      'مساحة الصدقة الجارية · ' +
        (wsData.timezone || 'Asia/Aden') +
        ' · حالة المحرك: ' +
        (ENGINE_LABELS[engineStatus] || engineStatus) +
        ' · ' +
        modeNote
    );
    const newWsBtn = el('button', 'btn btn-secondary btn-sm', '+ مساحة صدقة جديدة');
    newWsBtn.type = 'button';
    newWsBtn.addEventListener('click', openNewWorkspaceModal);
    heroTopRow.append(heroMeta, newWsBtn);
    hero.appendChild(heroTopRow);

    const heroTitle = el('h2', '', wsData.name);
    heroTitle.style.margin = '0';
    hero.appendChild(heroTitle);

    const heroDeceasedPill = el('div', 'dedication-pill');
    function updateHeroDeceasedDisplay(deceasedName) {
      const clean = String(deceasedName || '').trim();
      if (clean) {
        heroDeceasedPill.textContent = 'إهداء الصدقة الجارية على روح: ' + clean;
        heroDeceasedPill.classList.remove('hidden');
      } else {
        heroDeceasedPill.textContent = '';
        heroDeceasedPill.classList.add('hidden');
      }
    }
    updateHeroDeceasedDisplay(wsData.deceased_name);
    hero.appendChild(heroDeceasedPill);

    const heroNoteEl = el(
      'p',
      'meta-text',
      wsData.dedication_note || 'صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع'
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
      const emailText = el('strong', 'ltr mono', emailVal ? emailVal : 'غير محدد (يمكن إضافته أدناه)');
      emailChip.appendChild(emailText);
      heroContactStrip.appendChild(emailChip);
      heroContactStrip.appendChild(el('span', '', 'المنطقة الزمنية: ' + (tzVal || 'Asia/Aden')));
      heroContactStrip.appendChild(el('span', '', 'الحد اليومي: ' + (limitVal || 6) + ' منشورات'));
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

    // 2. KPI Strip
    const kpiGrid = el('section', 'kpi-grid');
    [
      ['إجمالي المكتبة', data.kpis.total_library],
      ['المنشورات المجدولة', data.kpis.scheduled_count],
      ['المنشورات المنشورة', data.kpis.published_count],
      ['النشر اليوم / الحد', (data.kpis.published_today ?? 0) + ' / ' + (wsData.daily_post_limit || 6)]
    ].forEach(([label, val]) => {
      const box = el('div', 'card card-kpi');
      box.appendChild(el('div', 'meta-text', label));
      box.appendChild(el('div', 'kpi-value', val));
      kpiGrid.appendChild(box);
    });
    wrap.appendChild(kpiGrid);

    // 3. White-Label Workspace & Dedication Customization Form
    const settingsCard = el('section', 'card card-gold form-stack');
    const settingsHead = el('div', 'card-header-row');
    settingsHead.appendChild(el('h3', '', 'تخصيص بيانات مساحة الصدقة الجارية والفقيد (إعدادات العميل)'));
    settingsHead.appendChild(el('span', 'card-badge is-gold', 'هوية قابلة للتخصيص'));
    settingsCard.appendChild(settingsHead);
    settingsCard.appendChild(
      el(
        'p',
        'meta-text',
        'عدّل اسم المساحة واسم الفقيد وعبارة الإهداء والبريد الإلكتروني والمنطقة الزمنية بحرية دون لمس الكود.'
      )
    );

    const settingsForm = el('form', 'form-stack');
    settingsForm.id = 'workspace-settings-form';
    settingsForm.noValidate = true;

    const rowA = el('div', 'field-grid-2');

    const nameField = el('div', 'form-stack');
    nameField.style.gap = '6px';
    nameField.appendChild(el('label', 'field-label', 'اسم المساحة / المنصة'));
    const wsNameInput = el('input', 'input');
    wsNameInput.id = 'ws-name-input';
    wsNameInput.type = 'text';
    wsNameInput.placeholder = 'مثال: أثر طيب | صدقة جارية';
    wsNameInput.value = wsData.name || '';
    nameField.appendChild(wsNameInput);

    const deceasedField = el('div', 'form-stack');
    deceasedField.style.gap = '6px';
    deceasedField.appendChild(el('label', 'field-label', 'اسم الفقيد / المهدى إليه'));
    const wsDeceasedInput = el('input', 'input');
    wsDeceasedInput.id = 'ws-deceased-input';
    wsDeceasedInput.type = 'text';
    wsDeceasedInput.placeholder = 'مثال: المرحوم بإذن الله ... (اختياري)';
    wsDeceasedInput.value = wsData.deceased_name || '';
    deceasedField.appendChild(wsDeceasedInput);

    rowA.append(nameField, deceasedField);

    // Dedication Note + Preset Dua Generator
    const dedicationField = el('div', 'form-stack');
    dedicationField.style.gap = '6px';
    const duaBar = el('div', 'dua-generator-bar');
    duaBar.appendChild(el('label', 'field-label', 'عبارة الإهداء / الدعاء'));

    const duaTools = el('div', 'btn-row');
    const duaTemplateSelect = el('select', 'select');
    duaTemplateSelect.style.width = 'auto';
    [
      ['0', 'دعاء شامل للفقيد / الصدقة'],
      ['1', 'دعاء قصير مؤثر'],
      ['2', 'دعاء للوالدين والعائلة'],
      ['3', 'صيغة مخصصة للبطاقات']
    ].forEach(([idx, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = idx;
      duaTemplateSelect.appendChild(opt);
    });
    const generateDuaBtn = el('button', 'btn btn-secondary btn-sm', 'توليد صيغة دعاء جاهزة');
    generateDuaBtn.type = 'button';
    duaTools.append(duaTemplateSelect, generateDuaBtn);
    duaBar.appendChild(duaTools);

    const wsDedicationInput = el('textarea', 'textarea');
    wsDedicationInput.id = 'ws-dedication-input';
    wsDedicationInput.rows = 3;
    wsDedicationInput.placeholder = 'اكتب عبارة الإهداء والدعاء التي تظهر في الواجهة...';
    wsDedicationInput.value = wsData.dedication_note || '';

    generateDuaBtn.addEventListener('click', () => {
      const templates = window.AtharApi.generateDedicationTemplates(wsDeceasedInput.value, wsNameInput.value);
      const picked = templates[Number(duaTemplateSelect.value) || 0] || templates[0];
      wsDedicationInput.value = picked.text;
      showToast('تم توليد صيغة الدعاء الجاهزة — يمكنك تعديلها أو حفظها مباشرة');
    });

    dedicationField.append(duaBar, wsDedicationInput);

    // Email + Timezone + Daily Post Limit
    const rowB = el('div', 'field-grid-2');

    const emailField = el('div', 'form-stack');
    emailField.style.gap = '6px';
    emailField.appendChild(el('label', 'field-label', 'البريد الإلكتروني للحساب / الإشعارات والتواصل'));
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

    const tzLimitGrid = el('div', 'field-grid-2');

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
    limitField.appendChild(el('label', 'field-label', 'الحد اليومي للنشر'));
    const limitInput = el('input', 'input ltr mono');
    limitInput.id = 'ws-limit-input';
    limitInput.type = 'number';
    limitInput.min = 1;
    limitInput.max = 50;
    limitInput.value = wsData.daily_post_limit || 6;
    limitField.appendChild(limitInput);

    tzLimitGrid.append(tzField, limitField);
    rowB.append(emailField, tzLimitGrid);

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

    settingsForm.append(rowA, dedicationField, rowB, settingsStatusBox, saveWsBtn);

    settingsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const nextName = wsNameInput.value.trim();
      const nextDeceased = wsDeceasedInput.value.trim();
      const nextDedication = wsDedicationInput.value.trim();
      const nextEmail = wsEmailInput.value.trim().toLowerCase();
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

      setSettingsStatus('', false);
      saveWsBtn.disabled = true;
      saveWsBtn.textContent = 'جاري حفظ التعديلات...';

      try {
        let updatedWs = Object.assign({}, wsData, {
          name: nextName,
          deceased_name: nextDeceased,
          dedication_note: nextDedication,
          contact_email: nextEmail,
          timezone: nextTz,
          daily_post_limit: nextLimit
        });

        if (window.AtharApi.hasLiveSession()) {
          const payload = {
            name: nextName,
            deceased_name: nextDeceased,
            dedication_note: nextDedication,
            contact_email: nextEmail,
            update_account_email: Boolean(syncEmailCheck.checked),
            timezone: nextTz,
            daily_post_limit: nextLimit
          };

          let res;
          try {
            res = await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/settings',
              {
                method: 'PATCH',
                body: JSON.stringify(payload)
              }
            );
          } catch (primaryErr) {
            if (/404|405|Not Found|Method Not Allowed/i.test(primaryErr.message || '')) {
              res = await window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId, {
                method: 'PATCH',
                body: JSON.stringify(payload)
              });
            } else {
              throw primaryErr;
            }
          }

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

        // Immediately reflect saved values in the hero card, top workspace selector, and KPI strip
        heroTitle.textContent = updatedWs.name;
        updateHeroDeceasedDisplay(updatedWs.deceased_name);
        heroNoteEl.textContent =
          updatedWs.dedication_note || 'صدقة جارية — اللهم تقبّل هذا العمل واجعله أثراً طيباً لا ينقطع';
        renderHeroContactStrip(updatedWs.contact_email, updatedWs.timezone, updatedWs.daily_post_limit);
        heroMeta.textContent =
          'مساحة الصدقة الجارية · ' +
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
          ? 'تم حفظ بيانات المساحة والفقيد في قاعدة البيانات السحابية بنجاح'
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

    viewport.replaceChildren(wrap);
  }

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

    const wrap = el('div', 'form-stack');
    const formCard = el('form', 'card card-emerald form-stack');
    formCard.appendChild(el('h3', '', 'إضافة نص إيماني جديد للمكتبة'));
    const titleInput = el('input', 'input');
    titleInput.placeholder = 'العنوان';
    titleInput.required = true;
    const refInput = el('input', 'input');
    refInput.placeholder = 'المرجع (مثال: سورة البقرة - الآية 286 أو صحيح مسلم - 1631)';
    const bodyInput = el('textarea', 'textarea');
    bodyInput.placeholder = 'النص الكامل...';
    bodyInput.required = true;
    const submitBtn = el('button', 'btn btn-primary', 'حفظ وفحص شرعي');
    submitBtn.type = 'submit';

    formCard.append(titleInput, refInput, bodyInput, submitBtn);
    formCard.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (window.AtharApi.hasLiveSession()) {
        submitBtn.disabled = true;
        try {
          await window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/content', {
            method: 'POST',
            body: JSON.stringify({
              category: 'general',
              title: titleInput.value,
              body_text: bodyInput.value,
              source_reference: refInput.value
            })
          });
          showToast('تمت إضافة النص وتدقيقه عبر الخادم السحابي');
          renderLibrary();
        } catch (err) {
          showToast(err.message || 'فشل حفظ النص', true);
        } finally {
          submitBtn.disabled = false;
        }
      } else {
        demo.items.unshift({
          id: 'c-' + Date.now(),
          category: 'general',
          title: titleInput.value,
          body_text: bodyInput.value,
          source_reference: refInput.value,
          verification_status: refInput.value ? 'verified' : 'needs_review',
          publish_count: 0
        });
        showToast('تمت إضافة النص في وضع العرض المحلي');
        renderLibrary();
      }
    });
    wrap.appendChild(formCard);

    (res.items || []).forEach((item) => {
      const card = el('article', 'card form-stack');
      const itemHead = el('div', 'card-header-row');
      itemHead.appendChild(
        el(
          'div',
          'meta-text',
          (CATEGORY_LABELS[item.category] || item.category) +
            (item.source_reference ? ' · ' + item.source_reference : '')
        )
      );
      const statusBadgeClass =
        item.verification_status === 'verified'
          ? 'mode-real'
          : item.verification_status === 'rejected'
            ? 'card-badge'
            : 'mode-mock';
      const statusBadge = el(
        'span',
        statusBadgeClass,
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
      wrap.appendChild(card);
    });

    viewport.replaceChildren(wrap);
  }

  async function renderVerifier() {
    const demo = window.AtharApi.demoState;
    let res;
    try {
      res = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/content', { items: demo.items });
    } catch (err) {
      showToast(err.message || 'تعذر تحميل قائمة المراجعة', true);
      syncAuthUI();
      return;
    }

    const pending = (res.items || []).filter((i) => i.verification_status === 'needs_review');
    const card = el('section', 'card card-gold form-stack');
    const verifierHead = el('div', 'card-header-row');
    verifierHead.appendChild(el('h3', '', 'طابور المراجعة الشرعية (ATHAR VERIFY)'));
    verifierHead.appendChild(el('span', 'card-badge is-gold', 'تدقيق بشري إلزامي'));
    card.appendChild(verifierHead);
    if (pending.length === 0) {
      card.appendChild(el('p', 'meta-text', 'لا توجد عناصر بانتظار المراجعة حالياً.'));
    } else {
      pending.forEach((item) => {
        const row = el('div', 'card form-stack');
        row.appendChild(el('strong', '', item.title));
        row.appendChild(el('p', 'naskh', item.body_text));
        const actions = el('div', 'btn-row');
        const approveBtn = el('button', 'btn btn-primary btn-sm', 'اعتماد للنشر');
        const rejectBtn = el('button', 'btn btn-danger btn-sm', 'رفض');

        approveBtn.addEventListener('click', async () => {
          if (window.AtharApi.hasLiveSession()) {
            try {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/verify/' + item.id + '/decision',
                {
                  method: 'POST',
                  body: JSON.stringify({ status: 'verified', reviewer_notes: 'اعتماد بشري' })
                }
              );
              showToast('تم اعتماد النص للنشر الآلي على الخادم');
              renderVerifier();
            } catch (err) {
              showToast(err.message || 'تعذر تسجيل القرار', true);
            }
          } else {
            item.verification_status = 'verified';
            showToast('تم اعتماد النص محلياً');
            renderVerifier();
          }
        });

        rejectBtn.addEventListener('click', async () => {
          if (window.AtharApi.hasLiveSession()) {
            try {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/verify/' + item.id + '/decision',
                {
                  method: 'POST',
                  body: JSON.stringify({ status: 'rejected', reviewer_notes: 'رفض بشري' })
                }
              );
              showToast('تم رفض النص وحظره على الخادم');
              renderVerifier();
            } catch (err) {
              showToast(err.message || 'تعذر تسجيل القرار', true);
            }
          } else {
            item.verification_status = 'rejected';
            showToast('تم رفض النص محلياً');
            renderVerifier();
          }
        });

        actions.append(approveBtn, rejectBtn);
        row.appendChild(actions);
        card.appendChild(row);
      });
    }
    viewport.replaceChildren(card);
  }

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
    const grid = el('div', 'split-grid');

    const ctrl = el('div', 'card card-emerald form-stack');
    ctrl.appendChild(el('h3', '', 'مصمم البطاقات الدعوية'));
    const selectItem = el('select', 'select');
    verified.forEach((v) => {
      const opt = el('option', '', v.title);
      opt.value = v.id;
      selectItem.appendChild(opt);
    });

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

    const activeWs = workspaces.find((w) => w.id === activeWorkspaceId);
    const footerInput = el('input', 'input');
    footerInput.value =
      activeWs && activeWs.deceased_name
        ? 'صدقة جارية على روح ' + activeWs.deceased_name + ' — ' + activeWs.name
        : 'صدقة جارية — ' + (activeWs ? activeWs.name : 'أثر طيب | لا ينقطع');

    const dlBtn = el('button', 'btn btn-primary', 'تنزيل PNG');
    ctrl.append(selectItem, selectTemplate, footerInput, dlBtn);

    const previewCard = el('div', 'card card-gold form-stack');
    const canvas = el('canvas', 'card-preview');
    previewCard.appendChild(canvas);

    function redraw() {
      const item = verified.find((x) => x.id === selectItem.value) || verified[0];
      if (!item) return;
      window.AtharCardDesigner.render(canvas, {
        template: selectTemplate.value,
        aspectRatio: '1:1',
        categoryLabel: CATEGORY_LABELS[item.category] || item.category,
        bodyText: item.body_text,
        sourceReference: item.source_reference,
        footerText: footerInput.value
      });
    }

    selectItem.addEventListener('change', redraw);
    selectTemplate.addEventListener('change', redraw);
    footerInput.addEventListener('input', redraw);
    dlBtn.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = 'athar-card.png';
      a.click();
    });

    grid.append(ctrl, previewCard);
    viewport.replaceChildren(grid);
    redraw();
  }

  // State for Scheduler page form, test-post panel, and schedule create/edit form
  let schedulerEditPageId = null;
  let schedulerEditScheduleId = null;
  let schedulerTestResult = null;
  let schedulerPollTimer = null;
  const memoryDraftTokens = {};

  function stopSchedulerPolling() {
    if (schedulerPollTimer) {
      clearInterval(schedulerPollTimer);
      schedulerPollTimer = null;
    }
  }

  async function renderScheduler() {
    stopSchedulerPolling();
    const demo = window.AtharApi.demoState;
    const isLive = window.AtharApi.hasLiveSession();
    let accRes = { accounts: [] };
    let schedRes = { schedules: [] };
    let contentRes = { items: [] };
    let dashRes = { workspace: demo.workspace };

    if (isLive) {
      const settled = await Promise.allSettled([
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/schedules'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/content'),
        window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId + '/dashboard')
      ]);

      if (settled[0].status === 'fulfilled') {
        accRes = settled[0].value || { accounts: [] };
        window.AtharApi.saveAccountsBackup(activeWorkspaceId, accRes.accounts || []);
      } else {
        const backupAccounts = window.AtharApi.loadAccountsBackup(activeWorkspaceId);
        if (backupAccounts) {
          accRes = { accounts: backupAccounts };
        } else {
          showToast((settled[0].reason && settled[0].reason.message) || 'تعذر تحميل الصفحات المرتبطة من الخادم', true);
          syncAuthUI();
        }
      }

      if (settled[1].status === 'fulfilled') {
        schedRes = settled[1].value || { schedules: [] };
        window.AtharApi.saveSchedulesBackup(activeWorkspaceId, schedRes.schedules || []);
      } else {
        schedRes = { schedules: window.AtharApi.loadSchedulesBackup(activeWorkspaceId) || demo.schedules };
      }

      if (settled[2].status === 'fulfilled') {
        contentRes = settled[2].value || { items: [] };
      } else {
        contentRes = { items: demo.items };
      }

      if (settled[3].status === 'fulfilled') {
        dashRes = settled[3].value || { workspace: demo.workspace };
      }
    } else {
      const backupAccounts = window.AtharApi.loadAccountsBackup(activeWorkspaceId);
      const backupSchedules = window.AtharApi.loadSchedulesBackup(activeWorkspaceId);
      accRes = { accounts: backupAccounts && backupAccounts.length > 0 ? backupAccounts : demo.accounts };
      schedRes = { schedules: backupSchedules && backupSchedules.length > 0 ? backupSchedules : demo.schedules };
      contentRes = { items: demo.items };
      dashRes = { workspace: demo.workspace };
    }

    let accounts = window.AtharApi.sanitizeAccountRecords(accRes.accounts || [], activeWorkspaceId);
    const rawSchedules = schedRes.schedules || [];
    const allItems = contentRes.items || [];
    const verifiedItems = allItems.filter((i) => i.verification_status === 'verified');
    const wsMeta = (dashRes && dashRes.workspace) || workspaces.find((w) => w.id === activeWorkspaceId) || demo.workspace;
    const wsTimezone = wsMeta.timezone || 'Asia/Aden';
    const wsEngineStatus = wsMeta.engine_status || 'running';
    const wsDailyLimit = wsMeta.daily_post_limit || 6;

    // Resolve authoritative account details so schedules never display "-" or old demo ID
    const realPilotAccount =
      accounts.find((a) => a.page_id === window.AtharApi.REAL_PILOT_PAGE_ID) || accounts[0] || null;

    function normalizeSchedulesList(list) {
      return (list || []).map((s) => {
        const linkedAcc =
          accounts.find((a) => a.id === s.social_account_id) ||
          accounts.find((a) => a.page_id === s.page_id) ||
          realPilotAccount;
        const linkedContent = s.content_id ? allItems.find((i) => i.id === s.content_id) : null;
        const resolvedPageId =
          linkedAcc && linkedAcc.page_id
            ? linkedAcc.page_id
            : s.page_id === window.AtharApi.LEGACY_DEMO_PAGE_ID
              ? window.AtharApi.REAL_PILOT_PAGE_ID
              : s.page_id || window.AtharApi.REAL_PILOT_PAGE_ID;
        const resolvedPageName =
          linkedAcc && linkedAcc.page_name
            ? linkedAcc.page_name
            : !s.page_name || s.page_name.indexOf('وضع المحاكاة') !== -1
              ? window.AtharApi.REAL_PILOT_PAGE_NAME
              : s.page_name;
        return Object.assign({}, s, {
          social_account_id: s.social_account_id || (linkedAcc ? linkedAcc.id : ''),
          page_id: resolvedPageId,
          page_name: resolvedPageName,
          content_title:
            s.content_title || (linkedContent ? linkedContent.title : 'اختيار ذكي تلقائي (من الموثق)')
        });
      });
    }

    let schedules = normalizeSchedulesList(rawSchedules);

    const wrap = el('div', 'form-stack');

    // 0. Engine & Timezone Status Bar
    const engineCard = el('section', 'card card-gold form-stack');
    const engineBar = el('div', 'engine-bar');
    const engineInfo = el('div', 'form-stack');
    engineInfo.style.gap = '4px';
    engineInfo.appendChild(
      el(
        'h3',
        '',
        'محرك النشر الآلي — ' + (ENGINE_LABELS[wsEngineStatus] || wsEngineStatus)
      )
    );
    engineInfo.appendChild(
      el(
        'p',
        'meta-text',
        'المنطقة الزمنية: ' +
          wsTimezone +
          ' · الحد اليومي: ' +
          wsDailyLimit +
          ' منشورات · النصوص الموثقة الجاهزة: ' +
          verifiedItems.length
      )
    );

    const engineControls = el('div', 'engine-inline-grid');
    const limitWrap = el('div', 'engine-field');
    limitWrap.appendChild(el('label', 'field-label', 'الحد اليومي'));
    const schedLimitInput = el('input', 'input ltr mono');
    schedLimitInput.type = 'number';
    schedLimitInput.min = 1;
    schedLimitInput.max = 50;
    schedLimitInput.value = wsDailyLimit;
    limitWrap.appendChild(schedLimitInput);

    const tzWrap = el('div', 'engine-field');
    tzWrap.appendChild(el('label', 'field-label', 'المنطقة الزمنية'));
    const schedTzSelect = el('select', 'select ltr');
    ['Asia/Aden', 'Asia/Riyadh', 'Asia/Dubai', 'Africa/Cairo', 'UTC'].forEach((tz) => {
      const opt = el('option', '', tz);
      opt.value = tz;
      schedTzSelect.appendChild(opt);
    });
    schedTzSelect.value = wsTimezone;
    tzWrap.appendChild(schedTzSelect);

    const saveEngineCfgBtn = el('button', 'btn btn-secondary btn-sm', 'حفظ الإعدادات');
    saveEngineCfgBtn.type = 'button';
    saveEngineCfgBtn.addEventListener('click', async () => {
      const nextLimit = Math.min(50, Math.max(1, Number(schedLimitInput.value) || 6));
      const nextTz = schedTzSelect.value || 'Asia/Aden';
      saveEngineCfgBtn.disabled = true;
      try {
        if (window.AtharApi.hasLiveSession()) {
          await window.AtharApi.request('/api/v1/workspaces/' + activeWorkspaceId, {
            method: 'PATCH',
            body: JSON.stringify({ daily_post_limit: nextLimit, timezone: nextTz, engine_status: 'running' })
          });
          showToast('تم حفظ إعدادات المحرك (' + nextTz + ' · الحد: ' + nextLimit + ')');
        } else {
          demo.workspace.daily_post_limit = nextLimit;
          demo.workspace.timezone = nextTz;
          demo.workspace.engine_status = 'running';
          showToast('تم تحديث إعدادات المحرك محلياً');
        }
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر حفظ إعدادات المحرك', true);
      } finally {
        saveEngineCfgBtn.disabled = false;
      }
    });

    const toggleEngineBtn = el(
      'button',
      wsEngineStatus === 'running' ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm',
      wsEngineStatus === 'running' ? 'إيقاف مؤقت' : 'تفعيل وضع يعمل بانتظام'
    );
    toggleEngineBtn.type = 'button';
    toggleEngineBtn.addEventListener('click', async () => {
      const action = wsEngineStatus === 'running' ? 'pause' : 'start';
      toggleEngineBtn.disabled = true;
      try {
        if (window.AtharApi.hasLiveSession()) {
          const res = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/engine/' + action,
            { method: 'POST' }
          );
          showToast(res.message || 'تم تحديث حالة المحرك');
        } else {
          demo.workspace.engine_status = action === 'start' ? 'running' : 'paused';
          showToast('تم تحديث حالة المحرك محلياً');
        }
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
      processDueBtn.disabled = true;
      try {
        if (window.AtharApi.hasLiveSession()) {
          try {
            const res = await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/process-due',
              { method: 'POST' }
            );
            showToast(res.message || 'تم فحص الجداول المستحقة');
          } catch (e) {
            if (/404|Not Found/i.test(e.message || '')) {
              const res = await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/engine/start',
                { method: 'POST' }
              );
              showToast(res.message || 'تم تشغيل المحرك وفحص المستحقات');
            } else {
              throw e;
            }
          }
        } else {
          showToast('يرجى تسجيل الدخول على الخادم السحابي لتشغيل النشر التلقائي');
        }
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر تشغيل المهام المستحقة', true);
      } finally {
        processDueBtn.disabled = false;
      }
    });

    engineControls.append(limitWrap, tzWrap, saveEngineCfgBtn, toggleEngineBtn, processDueBtn);
    engineBar.append(engineInfo, engineControls);
    engineCard.appendChild(engineBar);
    wrap.appendChild(engineCard);

    // 1. Top Grid: Connect/Edit Page Form + Direct Test Post Panel
    const topGrid = el('div', 'split-grid');

    // --- 1A. Connect / Edit Real Page Form ---
    const formCard = el('section', 'card card-emerald form-stack');
    const formHead = el('div', 'modal-head');
    formHead.style.marginBottom = '0';
    const formTitle = el(
      'h3',
      '',
      schedulerEditPageId
        ? 'تعديل بيانات الصفحة والرمز'
        : 'ربط وحفظ صفحة فيسبوك (Meta)'
    );
    const cancelEditBtn = el('button', 'btn btn-secondary btn-sm' + (schedulerEditPageId ? '' : ' hidden'), 'إلغاء التعديل');
    cancelEditBtn.type = 'button';
    formHead.append(formTitle, cancelEditBtn);
    formCard.appendChild(formHead);
    formCard.appendChild(
      el(
        'p',
        'meta-text',
        'أدخل معرّف الصفحة الرقمي (1451526404715614) ورمز الوصول الممدد (Extended Page Access Token). يُشفر الرمز على الخادم ولا يُعرض كاملاً بعد الحفظ.'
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
    platformSelect.value = 'facebook';
    platWrap.appendChild(platformSelect);

    const pidWrap = el('div', 'form-stack');
    pidWrap.style.gap = '6px';
    pidWrap.appendChild(el('label', 'field-label', 'معرّف الصفحة الرقمي (Page ID)'));
    const pageIdInput = el('input', 'input ltr mono');
    pageIdInput.id = 'connect-page-id-input';
    pageIdInput.type = 'text';
    pageIdInput.inputMode = 'numeric';
    pageIdInput.autocomplete = 'off';
    pageIdInput.spellcheck = false;
    pageIdInput.setAttribute('autocapitalize', 'off');
    pageIdInput.setAttribute('autocorrect', 'off');
    pageIdInput.placeholder = window.AtharApi.REAL_PILOT_PAGE_ID;
    pageIdInput.value = window.AtharApi.REAL_PILOT_PAGE_ID;
    pidWrap.appendChild(pageIdInput);

    row1.append(platWrap, pidWrap);

    const nameWrap = el('div', 'form-stack');
    nameWrap.style.gap = '6px';
    nameWrap.appendChild(el('label', 'field-label', 'اسم الصفحة (اختياري — الافتراضي: أثر طيب - لا ينقطع)'));
    const pageNameInput = el('input', 'input');
    pageNameInput.id = 'connect-page-name-input';
    pageNameInput.type = 'text';
    pageNameInput.autocomplete = 'off';
    pageNameInput.placeholder = window.AtharApi.REAL_PILOT_PAGE_NAME;
    pageNameInput.value = window.AtharApi.REAL_PILOT_PAGE_NAME;
    nameWrap.appendChild(pageNameInput);

    const tokenWrap = el('div', 'form-stack');
    tokenWrap.style.gap = '6px';
    tokenWrap.appendChild(el('label', 'field-label', 'رمز الوصول الممدد (Extended Page Access Token)'));
    const tokenGroup = el('div', 'input-group');
    const tokenInput = el('input', 'input ltr mono');
    tokenInput.id = 'connect-page-token-input';
    tokenInput.type = 'password';
    tokenInput.autocomplete = 'off';
    tokenInput.spellcheck = false;
    tokenInput.setAttribute('autocapitalize', 'off');
    tokenInput.setAttribute('autocorrect', 'off');
    tokenInput.placeholder = 'EAA... (رمز الوصول الممدد لصفحة فيسبوك)';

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
    connectStatusBox.id = 'connect-form-status';

    const savePageBtn = el('button', 'btn btn-primary btn-connect-submit', 'ربط وحفظ الصفحة');
    savePageBtn.id = 'connect-page-submit-btn';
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
      schedulerEditPageId = acc ? (acc.id || acc.page_id) : null;
      if (acc) {
        formTitle.textContent = 'تعديل بيانات الصفحة والرمز';
        cancelEditBtn.classList.remove('hidden');
        platformSelect.value = acc.platform || 'facebook';
        pageIdInput.value = acc.page_id || window.AtharApi.REAL_PILOT_PAGE_ID;
        pageNameInput.value = acc.page_name || window.AtharApi.REAL_PILOT_PAGE_NAME;
        tokenInput.value = '';
        setConnectFormStatus('', false);
      } else {
        formTitle.textContent = 'ربط وحفظ صفحة فيسبوك (Meta)';
        cancelEditBtn.classList.add('hidden');
        pageIdInput.value = window.AtharApi.REAL_PILOT_PAGE_ID;
        pageNameInput.value = window.AtharApi.REAL_PILOT_PAGE_NAME;
        tokenInput.value = '';
      }
      savePageBtn.disabled = false;
      savePageBtn.textContent = 'ربط وحفظ الصفحة';
      savePageBtn.classList.remove('hidden');
      savePageBtn.style.display = '';
    }

    cancelEditBtn.addEventListener('click', () => {
      applyAccountToEditForm(null);
      setConnectFormStatus('', false);
    });

    if (schedulerEditPageId) {
      const targetAcc = accounts.find((a) => a.id === schedulerEditPageId || a.page_id === schedulerEditPageId);
      if (targetAcc) {
        applyAccountToEditForm(targetAcc);
      }
    }

    // --- 1B. Direct Live Test Post Panel ---
    const testCard = el('section', 'card card-gold form-stack');
    testCard.appendChild(el('h3', '', 'اختبار منشور تجريبي مباشر'));
    testCard.appendChild(
      el(
        'p',
        'meta-text',
        'يرسل طلباً فورياً إلى الخادم لاختبار النشر على صفحة «أثر طيب - لا ينقطع» وعرض نتيجة الاستجابة ومعرّف المنشور.'
      )
    );

    const testTargetWrap = el('div', 'form-stack');
    testTargetWrap.style.gap = '6px';
    testTargetWrap.appendChild(el('label', 'field-label', 'الصفحة المستهدفة للاختبار'));
    const testAccountSelect = el('select', 'select');
    testAccountSelect.id = 'test-account-select';
    testTargetWrap.appendChild(testAccountSelect);

    const testMsgWrap = el('div', 'form-stack');
    testMsgWrap.style.gap = '6px';
    testMsgWrap.appendChild(el('label', 'field-label', 'نص المنشور التجريبي'));
    const testMessageInput = el('textarea', 'textarea');
    testMessageInput.rows = 3;
    testMessageInput.value = 'أثر طيب - لا ينقطع: رسالة اختبار النشر الآلي عبر منصة أثر';
    testMsgWrap.appendChild(testMessageInput);

    const runTestPostBtn = el('button', 'btn btn-amber', 'اختبار منشور تجريبي مباشر');
    runTestPostBtn.type = 'button';

    const testResultContainer = el('div', 'form-stack');
    testResultContainer.id = 'test-post-result-container';

    function renderTestResultBox() {
      testResultContainer.replaceChildren();
      if (!schedulerTestResult) return;
      const box = el(
        'div',
        'response-box ' + (schedulerTestResult.ok ? 'is-success' : 'is-error')
      );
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
      const cleanMsg = testMessageInput.value.trim() || 'أثر طيب - لا ينقطع: رسالة اختبار النشر الآلي عبر منصة أثر';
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
          message: 'يرجى اختيار صفحة محفوظة أو إدخال معرّف الصفحة ورمز الوصول في النموذج أولاً.'
        };
        renderTestResultBox();
        return;
      }

      runTestPostBtn.disabled = true;
      runTestPostBtn.textContent = 'جاري إرسال الاختبار...';
      try {
        if (window.AtharApi.hasLiveSession()) {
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

          try {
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
              post_id: res.post_id || res.id || '',
              message: res.message || (res.ok ? 'تم تنفيذ الاختبار بنجاح' : 'فشل الاختبار')
            };
          } catch (primaryErr) {
            if (selectedAcc && /404|Not Found/i.test(primaryErr.message || '')) {
              const testRes = await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts/' + selectedAcc.id + '/test',
                { method: 'POST' }
              );
              const schedExec = await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/schedules',
                {
                  method: 'POST',
                  body: JSON.stringify({
                    social_account_id: selectedAcc.id,
                    recurrence_rule: 'once',
                    publish_now: true
                  })
                }
              );
              const execInfo = schedExec.execution || {};
              schedulerTestResult = {
                ok: Boolean(execInfo.success ?? testRes.ok),
                status_code: execInfo.success ? 200 : 400,
                mode: testRes.mode || 'live_meta',
                post_id: execInfo.post_id || '',
                message: execInfo.message || testRes.message || 'تم فحص الصفحة وتنفيذ النشر الفوري'
              };
            } else {
              throw primaryErr;
            }
          }
        } else {
          const tokenCandidate = useDraft
            ? draftToken
            : memoryDraftTokens[selectedAcc ? selectedAcc.page_id : ''] || (selectedAcc ? selectedAcc.token_hint : '');
          const pid = selectedAcc ? selectedAcc.page_id : draftPageId;
          const isSim = window.AtharApi.isSimulationToken(tokenCandidate);
          schedulerTestResult = {
            ok: true,
            status_code: 200,
            mode: isSim ? 'simulation' : 'offline_backup',
            post_id: pid + '_' + String(Date.now()).slice(-8),
            message: isSim
              ? 'نجاح في وضع المحاكاة المحلي (سجّل الدخول للاتصال بالخادم السحابي ونشر المنشور فعلياً على فيسبوك).'
              : 'تم التحقق من البيانات محلياً؛ يرجى تسجيل الدخول على الخادم السحابي لإرسال المنشور الفعلي إلى فيسبوك.'
          };
        }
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
    testCard.append(testTargetWrap, testMsgWrap, runTestPostBtn, testResultContainer);
    renderTestResultBox();

    formCard.appendChild(connectForm);
    topGrid.append(formCard, testCard);
    wrap.appendChild(topGrid);

    // 2. Connected Pages List (updated in-place without rebuilding connectForm)
    const accCard = el('section', 'card card-emerald form-stack');
    accCard.id = 'connected-pages-section';

    function renderConnectedPagesSection() {
      accCard.replaceChildren();
      accCard.appendChild(el('h3', '', 'الصفحات المرتبطة (' + accounts.length + ')'));

      if (accounts.length === 0) {
        accCard.appendChild(
          el('p', 'meta-text', 'لا توجد صفحات مرتبطة حالياً. أضف معرّف الصفحة ورمز الوصول من النموذج أعلاه.')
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
        info.appendChild(el('h4', 'account-title', acc.page_name || window.AtharApi.REAL_PILOT_PAGE_NAME));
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
              ? 'بانتظار حفظ الرمز الممدد'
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
            window.AtharApi.saveAccountsBackup(activeWorkspaceId, accounts);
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

    wrap.appendChild(accCard);

    // Helper to keep test & schedule dropdowns synced in-place after connecting/deleting pages
    const sPageSelect = el('select', 'select');
    sPageSelect.id = 'sched-page-select';

    function syncAccountDropdowns() {
      const prevTestVal = testAccountSelect.value;
      testAccountSelect.replaceChildren();
      if (accounts.length === 0) {
        const opt = el('option', '', 'استخدام البيانات المدخلة في النموذج المجاور');
        opt.value = '__draft__';
        testAccountSelect.appendChild(opt);
      } else {
        accounts.forEach((acc) => {
          const modeText = window.AtharApi.isSimulationAccount(acc)
            ? 'محاكاة'
            : acc.connection_status === 'connected'
              ? 'حقيقي متصل'
              : 'بانتظار الرمز';
          const opt = el(
            'option',
            '',
            (acc.page_name || window.AtharApi.REAL_PILOT_PAGE_NAME) + ' (' + acc.page_id + ' · ' + modeText + ')'
          );
          opt.value = acc.id;
          testAccountSelect.appendChild(opt);
        });
        const draftOpt = el('option', '', 'استخدام المعرّف والرمز المدخلين في النموذج');
        draftOpt.value = '__draft__';
        testAccountSelect.appendChild(draftOpt);
        if (accounts.some((a) => a.id === prevTestVal)) {
          testAccountSelect.value = prevTestVal;
        }
      }

      const prevSchedVal = sPageSelect.value;
      sPageSelect.replaceChildren();
      if (accounts.length === 0) {
        const opt = el('option', '', 'يرجى ربط صفحة فيسبوك أولاً');
        opt.value = '';
        sPageSelect.appendChild(opt);
      } else {
        accounts.forEach((acc) => {
          const opt = el(
            'option',
            '',
            (acc.page_name || window.AtharApi.REAL_PILOT_PAGE_NAME) + ' (' + acc.page_id + ')'
          );
          opt.value = acc.id;
          sPageSelect.appendChild(opt);
        });
        if (accounts.some((a) => a.id === prevSchedVal)) {
          sPageSelect.value = prevSchedVal;
        } else {
          const pilot = accounts.find((a) => a.page_id === window.AtharApi.REAL_PILOT_PAGE_ID) || accounts[0];
          if (pilot) sPageSelect.value = pilot.id;
        }
      }
    }

    renderConnectedPagesSection();
    syncAccountDropdowns();

    // Connect Form Submit: strict e.preventDefault(), never hides/removes button, updates in-place
    connectForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const cleanPageId = window.AtharApi.normalizePageIdInput(pageIdInput.value);
      const cleanPageName = pageNameInput.value.trim() || window.AtharApi.REAL_PILOT_PAGE_NAME;
      const cleanToken = window.AtharApi.normalizeTokenInput(tokenInput.value);
      const cleanPlatform = platformSelect.value === 'instagram' ? 'instagram' : 'facebook';

      // Reflect normalized inputs back cleanly
      pageIdInput.value = cleanPageId;
      pageNameInput.value = cleanPageName;
      tokenInput.value = cleanToken;

      if (!/^\d{5,32}$/.test(cleanPageId)) {
        const msg = 'يرجى إدخال معرّف الصفحة الرقمي الصحيح (أرقام فقط، مثل: 1451526404715614)';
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
      savePageBtn.classList.remove('hidden');
      savePageBtn.style.display = '';

      try {
        if (window.AtharApi.hasLiveSession()) {
          const payload = {
            platform: cleanPlatform,
            page_id: cleanPageId,
            page_name: cleanPageName,
            access_token: cleanToken
          };
          if (schedulerEditPageId) {
            payload.account_id = schedulerEditPageId;
          }

          const res = await window.AtharApi.request(
            '/api/v1/workspaces/' + activeWorkspaceId + '/social-accounts',
            {
              method: 'POST',
              body: JSON.stringify(payload)
            }
          );

          const savedAcc = res.account || {};
          const mergedAcc = {
            id: savedAcc.id || schedulerEditPageId || cleanPageId,
            workspace_id: savedAcc.workspace_id || activeWorkspaceId,
            platform: savedAcc.platform || cleanPlatform,
            page_id: savedAcc.page_id || cleanPageId,
            page_name: savedAcc.page_name || cleanPageName,
            token_hint: savedAcc.token_hint || window.AtharApi.maskTokenHint(cleanToken),
            is_simulation:
              typeof savedAcc.is_simulation === 'boolean'
                ? savedAcc.is_simulation
                : window.AtharApi.isSimulationToken(cleanToken),
            token_expires_at: savedAcc.token_expires_at || null,
            connection_status: savedAcc.connection_status || 'connected',
            created_at: savedAcc.created_at || new Date().toISOString()
          };

          memoryDraftTokens[mergedAcc.page_id] = cleanToken;
          accounts = window.AtharApi.sanitizeAccountRecords(
            [
              mergedAcc,
              ...accounts.filter(
                (a) =>
                  a.id !== mergedAcc.id &&
                  !(a.page_id === mergedAcc.page_id && a.platform === mergedAcc.platform)
              )
            ],
            activeWorkspaceId
          );
          demo.accounts = accounts;
          // Metadata-only backup in localStorage (full access_token is never stored in browser)
          window.AtharApi.saveAccountsBackup(activeWorkspaceId, accounts);

          schedulerEditPageId = null;
          formTitle.textContent = 'ربط وحفظ صفحة فيسبوك (Meta)';
          cancelEditBtn.classList.add('hidden');
          tokenInput.value = '';

          renderConnectedPagesSection();
          syncAccountDropdowns();
          testAccountSelect.value = mergedAcc.id;
          sPageSelect.value = mergedAcc.id;

          const okMsg = 'تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية';
          setConnectFormStatus(okMsg + ' (' + mergedAcc.token_hint + ')', false);
          showToast(okMsg);
        } else {
          const hint = window.AtharApi.maskTokenHint(cleanToken);
          const isSim = window.AtharApi.isSimulationToken(cleanToken);
          memoryDraftTokens[cleanPageId] = cleanToken;
          const existingIdx = accounts.findIndex(
            (a) => a.page_id === cleanPageId && a.platform === cleanPlatform
          );
          const localAcc = {
            id: existingIdx >= 0 ? accounts[existingIdx].id : 'acc-' + Date.now(),
            workspace_id: activeWorkspaceId,
            platform: cleanPlatform,
            page_id: cleanPageId,
            page_name: cleanPageName,
            token_hint: hint,
            is_simulation: isSim,
            connection_status: 'connected'
          };
          accounts = window.AtharApi.sanitizeAccountRecords(
            [
              localAcc,
              ...accounts.filter(
                (a) => a.id !== localAcc.id && !(a.page_id === cleanPageId && a.platform === cleanPlatform)
              )
            ],
            activeWorkspaceId
          );
          demo.accounts = accounts;
          window.AtharApi.saveAccountsBackup(activeWorkspaceId, accounts);

          schedulerEditPageId = null;
          formTitle.textContent = 'ربط وحفظ صفحة فيسبوك (Meta)';
          cancelEditBtn.classList.add('hidden');
          tokenInput.value = '';

          renderConnectedPagesSection();
          syncAccountDropdowns();
          testAccountSelect.value = localAcc.id;
          sPageSelect.value = localAcc.id;

          const localMsg = 'تم حفظ بيانات الصفحة محلياً (' + hint + ') — سجّل الدخول للحفظ الدائم في قاعدة البيانات السحابية';
          setConnectFormStatus(localMsg, false);
          showToast(localMsg);
        }
      } catch (err) {
        const errMsg = (err && err.message) || 'تعذر ربط وحفظ الصفحة';
        setConnectFormStatus(errMsg, true);
        showToast(errMsg, true);
      } finally {
        savePageBtn.disabled = false;
        savePageBtn.textContent = 'ربط وحفظ الصفحة';
        savePageBtn.classList.remove('hidden');
        savePageBtn.style.display = '';
      }
    });

    // 3. Create / Update Automated Schedule Form (Verified Content Only)
    const schedFormCard = el('section', 'card card-gold form-stack');
    const schedFormHead = el('div', 'modal-head');
    schedFormHead.style.marginBottom = '0';
    schedFormHead.appendChild(
      el(
        'h3',
        '',
        schedulerEditScheduleId
          ? 'تحديث مهمة الجدولة الآلية'
          : 'إنشاء قاعدة جدولة جديدة للنشر الآلي (ATHAR ENGINE)'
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
        'يُسمح بالجدولة للنصوص المعتمدة شرعياً فقط (موثق) من مكتبة المحتوى، وتُرسل المواعيد بتوقيت ' + wsTimezone + '.'
      )
    );

    if (verifiedItems.length === 0) {
      schedFormCard.appendChild(
        el(
          'div',
          'alert-warning',
          'تنبيه: لا يوجد نص معتمد (موثق) في مكتبة المحتوى حالياً. يرجى اعتماد نص واحد على الأقل من تبويب «مكتبة المحتوى» أو «المدقق الشرعي» لتفعيل الجدولة والنشر.'
        )
      );
    }

    const schedForm = el('form', 'form-stack');
    const schedGrid = el('div', 'field-grid-2');

    // Page selection
    const sPageWrap = el('div', 'form-stack');
    sPageWrap.style.gap = '6px';
    sPageWrap.appendChild(el('label', 'field-label', 'الصفحة المستهدفة'));
    sPageWrap.appendChild(sPageSelect);

    // Content selection (verified only)
    const sContentWrap = el('div', 'form-stack');
    sContentWrap.style.gap = '6px';
    sContentWrap.appendChild(el('label', 'field-label', 'المحتوى الموثق (' + verifiedItems.length + ' متاح)'));
    const sContentSelect = el('select', 'select');
    const smartOpt = el('option', '', 'اختيار ذكي تلقائي (الأقل نشراً من النصوص الموثقة)');
    smartOpt.value = '';
    sContentSelect.appendChild(smartOpt);
    verifiedItems.forEach((item) => {
      const catLabel = CATEGORY_LABELS[item.category] || item.category;
      const opt = el('option', '', '[' + catLabel + '] ' + item.title);
      opt.value = item.id;
      sContentSelect.appendChild(opt);
    });
    sContentWrap.appendChild(sContentSelect);

    // Recurrence rule
    const sRecWrap = el('div', 'form-stack');
    sRecWrap.style.gap = '6px';
    sRecWrap.appendChild(el('label', 'field-label', 'نمط التكرار'));
    const sRecSelect = el('select', 'select');
    [
      ['once', 'once · مرة واحدة'],
      ['daily', 'daily · نشر يومي'],
      ['morning_adhkar', 'morning_adhkar · أذكار الصباح (يومي)'],
      ['evening_adhkar', 'evening_adhkar · أذكار المساء (يومي)'],
      ['fajr_adhkar', 'fajr_adhkar · أذكار الفجر (يومي)'],
      ['weekly', 'weekly · نشر أسبوعي'],
      ['friday_special', 'friday_special · سنن يوم الجمعة (أسبوعي)']
    ].forEach(([val, lbl]) => {
      const opt = el('option', '', lbl);
      opt.value = val;
      sRecSelect.appendChild(opt);
    });
    sRecSelect.value = 'daily';
    sRecWrap.appendChild(sRecSelect);

    // Datetime input always in Asia/Aden (+03:00), defaulting to current Aden time + 5 minutes
    const sTimeWrap = el('div', 'form-stack');
    sTimeWrap.style.gap = '6px';
    sTimeWrap.appendChild(el('label', 'field-label', 'وقت وموعد التنفيذ (Asia/Aden)'));
    const sTimeInput = el('input', 'input ltr mono');
    sTimeInput.type = 'datetime-local';
    sTimeInput.required = true;
    sTimeInput.value = window.AtharApi.utcIsoToAdenInput(new Date(Date.now() + 5 * 60000).toISOString(), 'Asia/Aden');
    sTimeWrap.appendChild(sTimeInput);

    schedGrid.append(sPageWrap, sContentWrap, sRecWrap, sTimeWrap);
    schedForm.appendChild(schedGrid);

    const editingSchedule = schedulerEditScheduleId
      ? schedules.find((s) => s.id === schedulerEditScheduleId)
      : null;
    if (editingSchedule) {
      if (editingSchedule.social_account_id) sPageSelect.value = editingSchedule.social_account_id;
      sContentSelect.value = editingSchedule.content_id || '';
      sRecSelect.value = editingSchedule.recurrence_rule || 'daily';
      sTimeInput.value = window.AtharApi.utcIsoToAdenInput(editingSchedule.scheduled_for, 'Asia/Aden');
    }

    const schedBtnRow = el('div', 'btn-row');
    const saveSchedBtn = el(
      'button',
      'btn btn-primary',
      editingSchedule ? 'حفظ تعديلات الجدولة' : 'حفظ الجدولة في الخادم'
    );
    saveSchedBtn.type = 'submit';
    saveSchedBtn.disabled = verifiedItems.length === 0 || accounts.length === 0;

    const publishNowSchedBtn = el('button', 'btn btn-amber', 'نشر فوري الآن');
    publishNowSchedBtn.type = 'button';
    publishNowSchedBtn.disabled = verifiedItems.length === 0 || accounts.length === 0;

    async function submitSchedule(publishNow) {
      const targetAccId = sPageSelect.value;
      if (!targetAccId) {
        showToast('يرجى ربط الصفحة الحقيقية (1451526404715614) أولاً', true);
        return;
      }
      if (verifiedItems.length === 0) {
        showToast('لا يوجد محتوى معتمد شرعياً (موثق) للنشر في المكتبة', true);
        return;
      }

      const selectedContentId = sContentSelect.value || null;
      const recurrenceRule = sRecSelect.value || 'daily';
      const scheduledIso = window.AtharApi.adenInputToUtcIso(sTimeInput.value, 'Asia/Aden');
      const targetAcc = accounts.find((a) => a.id === targetAccId) || realPilotAccount;
      const targetContent = selectedContentId ? verifiedItems.find((i) => i.id === selectedContentId) : null;

      saveSchedBtn.disabled = true;
      publishNowSchedBtn.disabled = true;
      try {
        if (window.AtharApi.hasLiveSession()) {
          if (editingSchedule && !publishNow) {
            await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + editingSchedule.id,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  social_account_id: targetAccId,
                  content_id: selectedContentId,
                  recurrence_rule: recurrenceRule,
                  scheduled_for: scheduledIso,
                  status: 'pending'
                })
              }
            );
            showToast('تم تحديث قاعدة الجدولة على الخادم السحابي بنجاح');
          } else {
            const res = await window.AtharApi.request(
              '/api/v1/workspaces/' + activeWorkspaceId + '/schedules',
              {
                method: 'POST',
                body: JSON.stringify({
                  social_account_id: targetAccId,
                  content_id: selectedContentId,
                  recurrence_rule: recurrenceRule,
                  scheduled_for: scheduledIso,
                  publish_now: Boolean(publishNow)
                })
              }
            );
            if (publishNow && res.execution) {
              showToast(res.execution.message || 'تم تنفيذ النشر الفوري', !res.execution.success);
            } else {
              showToast('تم حفظ الجدولة وإرسالها إلى الخادم السحابي بنجاح');
            }
          }
        } else {
          const localItem = {
            id: editingSchedule ? editingSchedule.id : 'sch-' + Date.now(),
            workspace_id: activeWorkspaceId,
            content_id: selectedContentId,
            content_title: targetContent ? targetContent.title : 'اختيار ذكي تلقائي (من الموثق)',
            social_account_id: targetAccId,
            page_id: targetAcc ? targetAcc.page_id : window.AtharApi.REAL_PILOT_PAGE_ID,
            page_name: targetAcc ? targetAcc.page_name : window.AtharApi.REAL_PILOT_PAGE_NAME,
            platform: targetAcc ? targetAcc.platform : 'facebook',
            recurrence_rule: recurrenceRule,
            scheduled_for: scheduledIso,
            status: publishNow ? 'published' : 'pending'
          };
          const nextLocal = schedules.filter((x) => x.id !== localItem.id);
          nextLocal.unshift(localItem);
          demo.schedules = nextLocal;
          window.AtharApi.saveSchedulesBackup(activeWorkspaceId, nextLocal);
          showToast(
            publishNow
              ? 'تم تسجيل النشر محلياً (سجّل الدخول للإرسال إلى فيسبوك عبر الخادم السحابي)'
              : 'تم حفظ الجدولة في التخزين المحلي الاحتياطي بنجاح'
          );
        }

        schedulerEditScheduleId = null;
        await renderScheduler();
      } catch (err) {
        showToast(err.message || 'تعذر حفظ مهمة الجدولة', true);
      } finally {
        saveSchedBtn.disabled = false;
        publishNowSchedBtn.disabled = false;
      }
    }

    schedForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitSchedule(false);
    });
    publishNowSchedBtn.addEventListener('click', () => submitSchedule(true));

    schedBtnRow.append(saveSchedBtn);
    if (!editingSchedule) {
      schedBtnRow.appendChild(publishNowSchedBtn);
    }
    schedForm.appendChild(schedBtnRow);
    schedFormCard.appendChild(schedForm);
    wrap.appendChild(schedFormCard);

    // 4. Automated Publish Queue Table (updated in-place from PostgreSQL without resetting forms)
    const schedCard = el('section', 'card card-emerald form-stack');

    async function refreshSchedulesFromServer(showFeedback) {
      if (!window.AtharApi.hasLiveSession()) return;
      try {
        const fresh = await window.AtharApi.request(
          '/api/v1/workspaces/' + activeWorkspaceId + '/schedules'
        );
        const list = Array.isArray(fresh && fresh.schedules) ? fresh.schedules : [];
        window.AtharApi.saveSchedulesBackup(activeWorkspaceId, list);
        schedules = normalizeSchedulesList(list);
        renderQueueSection();
        if (showFeedback) {
          showToast('تم تحديث طابور النشر الآلي مباشرة من قاعدة البيانات');
        }
      } catch (err) {
        if (showFeedback) {
          showToast((err && err.message) || 'تعذر تحديث الطابور من الخادم', true);
        }
      }
    }

    function renderQueueSection() {
      schedCard.replaceChildren();
      const queueHead = el('div', 'card-header-row');
      queueHead.appendChild(el('h3', '', 'طابور النشر الآلي (' + schedules.length + ')'));

      const queueActions = el('div', 'btn-row');
      if (window.AtharApi.hasLiveSession()) {
        const syncBtn = el('button', 'btn btn-secondary btn-sm', 'تحديث الحالة من الخادم');
        syncBtn.type = 'button';
        syncBtn.addEventListener('click', async () => {
          syncBtn.disabled = true;
          try {
            await refreshSchedulesFromServer(true);
          } finally {
            syncBtn.disabled = false;
          }
        });
        queueActions.appendChild(syncBtn);
      }
      queueHead.appendChild(queueActions);
      schedCard.appendChild(queueHead);

      if (schedules.length === 0) {
        schedCard.appendChild(el('p', 'meta-text', 'لا توجد مهام مجدولة حالياً.'));
        return;
      }

      const tblWrap = el('div', 'table-wrap');
      const tbl = el('table', 'table');
      const thead = el('thead');
      const hrow = el('tr');
      ['المحتوى', 'الصفحة', 'التكرار', 'موعد التنفيذ (Asia/Aden)', 'الحالة', 'إجراءات'].forEach((h) =>
        hrow.appendChild(el('th', '', h))
      );
      thead.appendChild(hrow);
      tbl.appendChild(thead);

      const tbody = el('tbody');
      schedules.forEach((s) => {
        const tr = el('tr');
        const pageCellText =
          (s.page_name || window.AtharApi.REAL_PILOT_PAGE_NAME) +
          (s.page_id ? ' (' + s.page_id + ')' : '');

        const statusCell = el('td', 'sched-status-' + (s.status || 'pending'), SCHED_STATUS_LABELS[s.status] || s.status);

        const actionCell = el('td');
        const rowBtns = el('div', 'btn-row');

        if (s.status !== 'published') {
          const runBtn = el('button', 'btn btn-primary btn-sm', 'تنفيذ الآن');
          runBtn.type = 'button';
          runBtn.addEventListener('click', async () => {
            runBtn.disabled = true;
            try {
              if (window.AtharApi.hasLiveSession()) {
                const res = await window.AtharApi.request(
                  '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + s.id + '/publish-now',
                  { method: 'POST' }
                );
                showToast(res.message || 'تم تنفيذ النشر الفوري', !res.success);
              } else {
                s.status = 'published';
                window.AtharApi.saveSchedulesBackup(activeWorkspaceId, schedules);
                showToast('تم تحديث الحالة محلياً (سجّل الدخول للنشر الفعلي عبر فيسبوك)');
              }
              await renderScheduler();
            } catch (err) {
              showToast(err.message || 'تعذر تنفيذ المهمة الآن', true);
            } finally {
              runBtn.disabled = false;
            }
          });

          const editSchedBtn = el('button', 'btn btn-secondary btn-sm', 'تعديل');
          editSchedBtn.type = 'button';
          editSchedBtn.addEventListener('click', () => {
            schedulerEditScheduleId = s.id;
            renderScheduler();
            schedFormCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });

          rowBtns.append(runBtn, editSchedBtn);
        }

        const delSchedBtn = el('button', 'btn btn-danger btn-sm', 'حذف');
        delSchedBtn.type = 'button';
        delSchedBtn.addEventListener('click', async () => {
          delSchedBtn.disabled = true;
          try {
            if (window.AtharApi.hasLiveSession()) {
              await window.AtharApi.request(
                '/api/v1/workspaces/' + activeWorkspaceId + '/schedules/' + s.id,
                { method: 'DELETE' }
              );
            }
            const remaining = schedules.filter((item) => item.id !== s.id);
            demo.schedules = remaining;
            window.AtharApi.saveSchedulesBackup(activeWorkspaceId, remaining);
            showToast('تم حذف مهمة الجدولة بنجاح');
            await renderScheduler();
          } catch (err) {
            showToast(err.message || 'تعذر حذف مهمة الجدولة', true);
          } finally {
            delSchedBtn.disabled = false;
          }
        });
        rowBtns.appendChild(delSchedBtn);
        actionCell.appendChild(rowBtns);

        tr.append(
          el('td', '', s.content_title || 'اختيار ذكي تلقائي (من الموثق)'),
          el('td', '', pageCellText),
          el('td', '', RECURRENCE_LABELS[s.recurrence_rule] || s.recurrence_rule),
          el('td', 'mono', window.AtharApi.formatAdenDateTime(s.scheduled_for, 'Asia/Aden')),
          statusCell,
          actionCell
        );
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      schedCard.appendChild(tblWrap);
    }

    renderQueueSection();
    wrap.appendChild(schedCard);

    viewport.replaceChildren(wrap);

    if (isLive) {
      schedulerPollTimer = setInterval(() => {
        if (activeTab !== 'scheduler' || !window.AtharApi.hasLiveSession()) {
          stopSchedulerPolling();
          return;
        }
        refreshSchedulesFromServer(false);
      }, 30000);
    }
  }

  async function renderAnalytics() {
    const demo = window.AtharApi.demoState;
    let res;
    try {
      res = await fetchLiveOrDemo('/api/v1/workspaces/' + activeWorkspaceId + '/analytics', { logs: demo.logs });
    } catch (err) {
      showToast(err.message || 'تعذر تحميل السجلات', true);
      syncAuthUI();
      return;
    }

    const card = el('section', 'card card-gold form-stack');
    const logHead = el('div', 'card-header-row');
    logHead.appendChild(el('h3', '', 'سجل عمليات النشر'));
    logHead.appendChild(el('span', 'card-badge is-gold', ((res.logs || []).length) + ' عملية مسجلة'));
    card.appendChild(logHead);

    const tblWrap = el('div', 'table-wrap');
    const tbl = el('table', 'table');
    const thead = el('thead');
    const hrow = el('tr');
    ['التاريخ والوقت', 'الصفحة', 'الحالة', 'معرّف المنشور / التفاصيل'].forEach((h) => hrow.appendChild(el('th', '', h)));
    thead.appendChild(hrow);
    tbl.appendChild(thead);

    const tbody = el('tbody');
    (res.logs || []).forEach((l) => {
      const tr = el('tr');
      const rawStatus = String(l.status || '').toLowerCase();
      const statusClass =
        rawStatus === 'published' || rawStatus === 'success' || rawStatus === 'نجاح'
          ? 'sched-status-published'
          : rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'فشل'
            ? 'sched-status-failed'
            : 'sched-status-pending';
      tr.append(
        el('td', 'mono', l.published_at ? window.AtharApi.formatAdenDateTime(l.published_at, 'Asia/Aden') : '—'),
        el('td', '', l.page_name || '—'),
        el('td', statusClass, l.status || '—'),
        el('td', 'mono', l.platform_post_id || l.error_message || '—')
      );
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    card.appendChild(tblWrap);
    viewport.replaceChildren(card);
  }

  function navigateToTab(tabId) {
    if (!VALID_TABS.has(tabId)) return;
    if (tabId !== 'scheduler') {
      stopSchedulerPolling();
    }
    activeTab = tabId;
    sessionStorage.setItem('athar_active_tab', activeTab);
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderActiveTab();
  }

  async function copyTextToClipboard(text, btnEl, label) {
    const clean = String(text || '').trim();
    if (!clean) return;
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(clean);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = clean;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      ta.remove();
    }
    if (copied) {
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = 'تم النسخ ✓';
        setTimeout(() => {
          btnEl.textContent = orig;
        }, 1800);
      }
      showToast('تم نسخ ' + (label || 'النص') + ' بنجاح');
    } else {
      showToast('تعذر النسخ التلقائي — يمكنك التظليل والنسخ يدوياً', true);
    }
  }

  function safeExternalUrl(rawUrl) {
    const val = String(rawUrl || '').trim();
    if (/^(https?:\/\/|mailto:|tel:)/i.test(val)) return val;
    return 'https://wa.me/967717763050';
  }

  const guideOpenState = {
    'guide-sec-1': true,
    'guide-sec-2': true,
    'guide-sec-3': false,
    'guide-sec-4': false,
    'guide-sec-5': false
  };

  function renderGuide() {
    const wrap = el('div', 'guide-wrap');
    const currentApiBase = window.AtharApi.getApiBase() || window.AtharApi.DEFAULT_API_BASE;
    const currentPageUrl = window.location.href.split('#')[0];
    let licenseCfg = window.AtharApi.getGuideLicenseConfig();

    function buildCopyRow(label, value, isLtr) {
      const box = el('div', 'guide-copy-row');
      const meta = el('div', 'guide-copy-meta');
      meta.appendChild(el('span', 'guide-copy-label', label));
      const valEl = el('code', 'guide-code-val' + (isLtr ? ' ltr mono' : ''), value);
      meta.appendChild(valEl);

      const copyBtn = el('button', 'btn btn-secondary btn-sm', 'نسخ');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', () => copyTextToClipboard(value, copyBtn, label));
      box.append(meta, copyBtn);
      return box;
    }

    function buildStepItem(titleBold, restText) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = titleBold + ' ';
      li.appendChild(strong);
      li.appendChild(document.createTextNode(restText));
      return li;
    }

    const sectionControllers = [];

    function buildCollapsibleSection(id, stepNum, title, subtitle, buildBody) {
      const sec = el('section', 'guide-section');
      sec.id = id;

      const toggleBtn = el('button', 'guide-section-toggle');
      toggleBtn.type = 'button';

      const titleWrap = el('div', 'guide-section-title-wrap');
      titleWrap.appendChild(el('span', 'guide-step-badge', stepNum));
      const titleTexts = el('div', '');
      titleTexts.appendChild(el('h3', 'guide-section-title', title));
      titleTexts.appendChild(el('p', 'guide-section-sub', subtitle));
      titleWrap.appendChild(titleTexts);

      const chevron = el('span', 'guide-chevron', '');
      toggleBtn.append(titleWrap, chevron);

      const body = el('div', 'guide-section-body');
      buildBody(body);

      function syncOpenState() {
        const isOpen = Boolean(guideOpenState[id]);
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
        body.classList.toggle('hidden', !isOpen);
        chevron.textContent = isOpen ? 'طي القسم ▲' : 'عرض التفاصيل ▼';
      }

      toggleBtn.addEventListener('click', () => {
        guideOpenState[id] = !guideOpenState[id];
        syncOpenState();
      });

      syncOpenState();
      sectionControllers.push({ id, sec, syncOpenState });
      sec.append(toggleBtn, body);
      return sec;
    }

    // 0. Hero + Quick Navigation Bar
    const hero = el('section', 'card form-stack guide-hero');
    const heroHead = el('div', 'guide-hero-head');
    const heroTitleBlock = el('div', 'form-stack');
    heroTitleBlock.style.gap = '4px';
    heroTitleBlock.appendChild(el('h2', '', 'دليل التشغيل الشامل للعملاء — منصة أثر (ATHAR AI)'));
    heroTitleBlock.appendChild(
      el(
        'p',
        'meta-text',
        'دليل عملي خطوة بخطوة لتجهيز صفحة فيسبوك، استخراج الرمز الممدد، تخصيص مساحة الصدقة الجارية، وتشغيل النشر الآلي اليومي.'
      )
    );

    const toolbar = el('div', 'btn-row');
    const expandAllBtn = el('button', 'btn btn-secondary btn-sm', 'فتح كل الأقسام');
    expandAllBtn.type = 'button';
    expandAllBtn.addEventListener('click', () => {
      sectionControllers.forEach((c) => {
        guideOpenState[c.id] = true;
        c.syncOpenState();
      });
    });

    const collapseAllBtn = el('button', 'btn btn-secondary btn-sm', 'طي كل الأقسام');
    collapseAllBtn.type = 'button';
    collapseAllBtn.addEventListener('click', () => {
      sectionControllers.forEach((c) => {
        guideOpenState[c.id] = false;
        c.syncOpenState();
      });
    });
    toolbar.append(expandAllBtn, collapseAllBtn);
    heroHead.append(heroTitleBlock, toolbar);

    const toc = el('nav', 'guide-toc');
    toc.setAttribute('aria-label', 'التنقل السريع في الدليل');
    [
      ['guide-sec-1', '1. الاستلام والبدء وطلب نسخة'],
      ['guide-sec-2', '2. تجهيز صفحة فيسبوك'],
      ['guide-sec-3', '3. استخراج وتمديد الرمز'],
      ['guide-sec-4', '4. إدخال البيانات وحفظها'],
      ['guide-sec-5', '5. اختبار وتشغيل النشر الآلي']
    ].forEach(([targetId, label]) => {
      const tocBtn = el('button', 'guide-toc-btn', label);
      tocBtn.type = 'button';
      tocBtn.addEventListener('click', () => {
        guideOpenState[targetId] = true;
        const ctrl = sectionControllers.find((c) => c.id === targetId);
        if (ctrl) {
          ctrl.syncOpenState();
          ctrl.sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      toc.appendChild(tocBtn);
    });

    hero.append(heroHead, toc);
    wrap.appendChild(hero);

    // 1. Receiving the System, Getting Started & Order/License Card
    wrap.appendChild(
      buildCollapsibleSection(
        'guide-sec-1',
        '01',
        'الحصول على نسخة النظام والبدء بعد الاستلام',
        'خطوات الدخول إلى المنصة، ربط الخادم السحابي، وطلب نسخة أو ترخيص جديد',
        (body) => {
          const steps = el('ol', 'guide-steps-list');
          steps.append(
            buildStepItem(
              'استلام ملفات وروابط المنصة:',
              'بعد استلام نسختك، ستتوفر لديك الواجهة الأمامية للمنصة (frontend) ورابط الخادم السحابي (FastAPI) الذي يعالج المصادقة وتشفير الرموز وجدولة النشر.'
            ),
            buildStepItem(
              'التحقق من رابط الخادم في القائمة الجانبية:',
              'تأكد من وجود رابط الخادم في خانة «رابط الخادم (API URL)» واضغط «حفظ الاتصال» ليظهر إشعار نجاح الاتصال.'
            ),
            buildStepItem(
              'تسجيل الدخول أو إنشاء حساب العميل:',
              'اضغط زر «تسجيل الدخول» الأخضر في الشريط العلوي، وأدخل بريدك الإلكتروني وكلمة المرور (أو اختر «حساب جديد» لتوليد مساحة صدقة جارية مستقلة ومعزولة لك).'
            ),
            buildStepItem(
              'التبديل بين الوضع السحابي والمحلي:',
              'تظهر عبارة «متصل بالخادم السحابي» باللون الأخضر بمجرد تسجيل الدخول بنجاح، وتُحفظ إعداداتك في قاعدة البيانات السحابية بشكل دائم.'
            )
          );
          body.appendChild(steps);

          const copyGrid = el('div', 'guide-copy-grid');
          copyGrid.append(
            buildCopyRow('رابط الخادم السحابي الافتراضي (API URL)', currentApiBase, true),
            buildCopyRow('رابط الواجهة الحالي', currentPageUrl, true)
          );
          body.appendChild(copyGrid);

          // Customizable Order / License Card
          const licenseCard = el('div', 'guide-license-box');
          const licHead = el('div', 'hero-top-row');
          const licTitle = el('h4', '', 'الحصول على نسخة من النظام أو طلب ترخيص تشغيل');
          licTitle.style.margin = '0';
          licTitle.style.color = 'var(--emerald)';
          const toggleEditLicBtn = el('button', 'btn btn-secondary btn-sm', 'تخصيص بيانات الطلب والتواصل');
          toggleEditLicBtn.type = 'button';
          licHead.append(licTitle, toggleEditLicBtn);

          const licNoteEl = el('p', 'meta-text', '');
          licNoteEl.style.margin = '0';
          licNoteEl.style.color = 'var(--text-main)';
          licNoteEl.style.fontSize = '0.86rem';

          const licInfoGrid = el('div', 'guide-copy-grid');
          const licActions = el('div', 'guide-license-actions');
          const licEditForm = el('form', 'form-stack hidden');
          licEditForm.style.paddingTop = '10px';
          licEditForm.style.borderTop = '1px dashed var(--border-hairline)';

          function renderLicenseBoxContent() {
            licNoteEl.textContent = licenseCfg.license_note;
            licInfoGrid.replaceChildren(
              buildCopyRow('الجهة / المطوّر المعتمد', licenseCfg.provider_name, false),
              buildCopyRow('رقم التواصل / واتساب الطلبات', licenseCfg.phone, true)
            );
            if (licenseCfg.email) {
              licInfoGrid.appendChild(buildCopyRow('البريد الإلكتروني للطلبات', licenseCfg.email, true));
            }
            licInfoGrid.appendChild(buildCopyRow('رابط طلب نسخة / ترخيص جديد', licenseCfg.order_url, true));

            licActions.replaceChildren();
            const orderLink = el('a', 'btn btn-primary btn-sm guide-link-btn', 'طلب نسخة أو ترخيص جديد الآن');
            orderLink.href = safeExternalUrl(licenseCfg.order_url);
            orderLink.target = '_blank';
            orderLink.rel = 'noopener noreferrer';

            const callLink = el('a', 'btn btn-amber btn-sm guide-link-btn', 'اتصال مباشر (' + licenseCfg.phone + ')');
            callLink.href = 'tel:' + String(licenseCfg.phone || '').replace(/[^\d+]/g, '');

            licActions.append(orderLink, callLink);
          }

          renderLicenseBoxContent();

          const licEditRow1 = el('div', 'field-grid-2');
          const provIn = el('input', 'input');
          provIn.value = licenseCfg.provider_name;
          provIn.placeholder = 'اسم المزود / المطور';
          const phoneIn = el('input', 'input ltr mono');
          phoneIn.value = licenseCfg.phone;
          phoneIn.placeholder = '00967717763050';
          licEditRow1.append(provIn, phoneIn);

          const licEditRow2 = el('div', 'field-grid-2');
          const orderUrlIn = el('input', 'input ltr');
          orderUrlIn.type = 'url';
          orderUrlIn.value = licenseCfg.order_url;
          orderUrlIn.placeholder = 'https://wa.me/967717763050 أو رابط متجرك';
          const licEmailIn = el('input', 'input ltr');
          licEmailIn.type = 'email';
          licEmailIn.value = licenseCfg.email || '';
          licEmailIn.placeholder = 'sales@example.com (اختياري)';
          licEditRow2.append(orderUrlIn, licEmailIn);

          const licNoteIn = el('textarea', 'textarea');
          licNoteIn.rows = 2;
          licNoteIn.value = licenseCfg.license_note;
          licNoteIn.placeholder = 'وصف بطاقة الحصول على نسخة أو الترخيص...';

          const licEditBtns = el('div', 'btn-row');
          const saveLicBtn = el('button', 'btn btn-primary btn-sm', 'حفظ بيانات الطلب');
          saveLicBtn.type = 'submit';
          const resetLicBtn = el('button', 'btn btn-secondary btn-sm', 'استعادة الافتراضي');
          resetLicBtn.type = 'button';
          licEditBtns.append(saveLicBtn, resetLicBtn);

          licEditForm.append(
            el('label', 'field-label', 'اسم المزود ورقم التواصل'),
            licEditRow1,
            el('label', 'field-label', 'رابط طلب النسخة / الترخيص والبريد الإلكتروني'),
            licEditRow2,
            el('label', 'field-label', 'رسالة بطاقة الطلب'),
            licNoteIn,
            licEditBtns
          );

          toggleEditLicBtn.addEventListener('click', () => {
            licEditForm.classList.toggle('hidden');
          });

          licEditForm.addEventListener('submit', (e) => {
            e.preventDefault();
            if (licEmailIn.value.trim() && !window.AtharApi.isValidEmail(licEmailIn.value)) {
              showToast('صيغة البريد الإلكتروني غير صحيحة', true);
              return;
            }
            licenseCfg = window.AtharApi.saveGuideLicenseConfig({
              provider_name: provIn.value,
              phone: phoneIn.value,
              email: licEmailIn.value,
              order_url: orderUrlIn.value,
              license_note: licNoteIn.value
            });
            renderLicenseBoxContent();
            licEditForm.classList.add('hidden');
            showToast('تم حفظ وتخصيص بطاقة طلب النسخة والترخيص بنجاح');
          });

          resetLicBtn.addEventListener('click', () => {
            licenseCfg = window.AtharApi.resetGuideLicenseConfig();
            provIn.value = licenseCfg.provider_name;
            phoneIn.value = licenseCfg.phone;
            licEmailIn.value = licenseCfg.email || '';
            orderUrlIn.value = licenseCfg.order_url;
            licNoteIn.value = licenseCfg.license_note;
            renderLicenseBoxContent();
            showToast('تمت استعادة بيانات الطلب الافتراضية');
          });

          licenseCard.append(licHead, licNoteEl, licInfoGrid, licActions, licEditForm);
          body.appendChild(licenseCard);
        }
      )
    );

    // 2. Creating & Preparing Facebook Public Page & Linking to أثر طيب - لا ينقطع
    wrap.appendChild(
      buildCollapsibleSection(
        'guide-sec-2',
        '02',
        'إنشاء صفحة عامة على فيسبوك وتجهيزها وربطها بصفحة «أثر طيب - لا ينقطع»',
        'تجهيز الهوية البصرية، ضبط الصلاحيات، ومواءمة الصفحة المرجعية أو صفحة العميل الخاصة',
        (body) => {
          const steps = el('ol', 'guide-steps-list');
          steps.append(
            buildStepItem(
              'إنشاء صفحة عامة جديدة:',
              'من حسابك الشخصي على فيسبوك افتح قائمة «الصفحات (Pages)» ثم اضغط «إنشاء صفحة جديدة (Create New Page)»، واختر اسم الصفحة (مثال: «أثر طيب - لا ينقطع» أو اسم الصدقة الجارية الخاصة بالفقيد).'
            ),
            buildStepItem(
              'اختيار الفئة والنبذة التعريفية:',
              'اختر فئة مناسبة مثل «منظمة دينية» أو «عمل خيري / مجتمع»، وأضف في النبذة عبارة الإهداء والصدقة الجارية.'
            ),
            buildStepItem(
              'رفع صورة الملف الشخصي والغلاف:',
              'ارفع صورة ملف شخصي مربعة (1:1 بأبعاد 512×512 بكسل على الأقل) تحمل شعاراً هادئاً، وصورة غلاف (820×312 بكسل) بهوية خضراء وبيضاء متناسقة مع البطاقات الدعوية.'
            ),
            buildStepItem(
              'الربط بصفحة «أثر طيب - لا ينقطع» أو صفحتك المستقلة:',
              'عند العمل على الصفحة التجريبية/الرسمية «أثر طيب - لا ينقطع»، يُعتمد المعرّف المرجعي 1451526404715614. وإذا أردت النشر على صفحتك الجديدة الخاصة، استخرج معرّف صفحتك الرقمي الخاص واستبدله في حقل المعرّف داخل تبويب «الصفحات والجدولة».'
            ),
            buildStepItem(
              'التحقق من صلاحيات المسؤول للنشر التلقائي:',
              'تأكد من أن الصفحة منشورة (Published) وليست مسودة مخفية، وأن حسابك في فيسبوك يمتلك صلاحية «التحكم الكامل (Full Control)» ضمن إعدادات «الوصول إلى الصفحة (Page Access)» في Meta Business Suite حتى يسمح فيسبوك لـ Graph API بالنشر الآلي.'
            )
          );
          body.appendChild(steps);

          const copyGrid = el('div', 'guide-copy-grid');
          copyGrid.append(
            buildCopyRow('المعرّف المرجعي لصفحة «أثر طيب - لا ينقطع»', window.AtharApi.REAL_PILOT_PAGE_ID, true),
            buildCopyRow('اسم الصفحة المرجعي الافتراضي', window.AtharApi.REAL_PILOT_PAGE_NAME, false)
          );
          body.appendChild(copyGrid);
        }
      )
    );

    // 3. Extracting Page ID & Extending Page Access Token
    wrap.appendChild(
      buildCollapsibleSection(
        'guide-sec-3',
        '03',
        'استخراج وتمديد معرّف الصفحة (Page ID) والرمز الممدد (Extended Page Access Token)',
        'الحصول على المعرّف الرقمي الصحيح وتوليد رمز وصول طويل الأمد لا ينقطع',
        (body) => {
          const steps = el('ol', 'guide-steps-list');
          steps.append(
            buildStepItem(
              'استخراج معرّف الصفحة الرقمي (Page ID):',
              'افتح صفحتك على فيسبوك -> انتقل إلى «حول (About)» -> «شفافية الصفحة (Page Transparency)» وانسخ الرقم الظاهر تحت «معرّف الصفحة (Page ID)». تأكد أن المعرّف أرقام إنجليزية متصلة فقط دون مسافات (مثال: 1451526404715614).'
            ),
            buildStepItem(
              'إنشاء تطبيق في Meta Developers:',
              'ادخل إلى developers.facebook.com -> «My Apps» -> «Create App»، واختر نوع التطبيق «Business»، ثم أضف منتج «Facebook Login for Business» أو استخدم أداة Graph API Explorer.'
            ),
            buildStepItem(
              'توليد رمز الوصول ومنح صلاحيات النشر:',
              'في أداة Graph API Explorer اختر تطبيقك، ثم أضف الصلاحيات الثلاث اللازمة: pages_manage_posts و pages_read_engagement و pages_show_list، ثم اضغط «Generate Access Token» ووافق على ربط الصفحة المطلوبة.'
            ),
            buildStepItem(
              'تمديد الرمز عبر Access Token Debugger:',
              'انسخ الرمز الأولي، وافتح أداة Access Token Debugger، والصق الرمز واضغط «Debug»، ثم انزل للأسفل واضغط زر «Extend Access Token» للحصول على User Token ممدد (60 يوماً).'
            ),
            buildStepItem(
              'استخراج رمز الصفحة الدائم (Extended Page Access Token):',
              'ارجع إلى Graph API Explorer والصق الرمز الممدد في خانة Access Token، ثم نفّذ الاستعلام GET /me/accounts?fields=id,name,access_token. انسخ قيمة access_token الخاصة بصفحتك (تبدأ عادةً بـ EAA...) وتحقق في Debugger أن حقل Expires يظهر «Never».'
            )
          );
          body.appendChild(steps);

          const copyGrid = el('div', 'guide-copy-grid');
          copyGrid.append(
            buildCopyRow('بوابة مطوري ميتا (Meta Developers)', 'https://developers.facebook.com/tools/explorer/', true),
            buildCopyRow('أداة تمديد الرمز (Token Debugger)', 'https://developers.facebook.com/tools/debug/accesstoken/', true),
            buildCopyRow('الصلاحيات المطلوبة', 'pages_manage_posts,pages_read_engagement,pages_show_list', true),
            buildCopyRow('استعلام استخراج رمز الصفحة الدائم', 'me/accounts?fields=id,name,access_token', true)
          );
          body.appendChild(copyGrid);

          const warn = el(
            'div',
            'guide-callout is-warn',
            'تنبيه أمان مهم: لا تنسخ أي رمز يبدأ بـ MOCK_ عند النشر الفعلي؛ الرمز الحقيقي يبدأ بـ EAA ويتجاوز 120 حرفاً. يقوم الخادم السحابي بتشفير الرمز وحفظه بأمان ولا يعرضه كاملاً في المتصفح.'
          );
          body.appendChild(warn);
        }
      )
    );

    // 4. Entering & Saving Workspace & Page Data in ATHAR AI
    wrap.appendChild(
      buildCollapsibleSection(
        'guide-sec-4',
        '04',
        'إدخال البيانات في النظام وحفظها وتأكيد ثبات الربط',
        'تخصيص بيانات الفقيد والبريد الإلكتروني وحفظ معرّف الصفحة والرمز الممدد في قاعدة البيانات',
        (body) => {
          const steps = el('ol', 'guide-steps-list');
          steps.append(
            buildStepItem(
              'تخصيص بيانات المساحة والفقيد في «لوحة التحكم»:',
              'ادخل إلى تبويب «لوحة التحكم»، وفي نموذج «تخصيص بيانات مساحة الصدقة الجارية والفقيد» أدخل: اسم المساحة، اسم الفقيد / المهدى إليه، وعبارة الإهداء أو الدعاء (أو اضغط «توليد صيغة دعاء جاهزة»).'
            ),
            buildStepItem(
              'ضبط البريد والمنطقة الزمنية والحد اليومي:',
              'أدخل البريد الإلكتروني الصحيح للإشعارات والتواصل (ويمكنك تفعيل خيار «تحديث بريد تسجيل الدخول للحساب أيضاً» عند الحاجة)، واختر المنطقة الزمنية (مثل Asia/Aden) والحد اليومي للمنشورات (مثل 6)، ثم اضغط «حفظ بيانات المساحة والإعدادات».'
            ),
            buildStepItem(
              'إدخال معرّف الصفحة والرمز الممدد في «الصفحات والجدولة»:',
              'انتقل إلى تبويب «الصفحات والجدولة»، وفي بطاقة «ربط وحفظ صفحة فيسبوك (Meta)» أدخل معرّف الصفحة الرقمي (مثل 1451526404715614)، واسم الصفحة، ثم الصق الرمز الممدد (EAA...) في حقل رمز الوصول.'
            ),
            buildStepItem(
              'حفظ الربط والتأكد من ثباته في الخادم:',
              'اضغط «ربط وحفظ الصفحة». يجب أن تظهر رسالة خضراء: «تم ربط وحفظ الصفحة بنجاح في قاعدة البيانات السحابية»، وتتحول حالة البطاقة في قائمة الصفحات المرتبطة إلى «مرتبط حقيقي · جاهز للنشر» بدلاً من «وضع المحاكاة (MOCK)» أو «بانتظار حفظ الرمز الممدد».'
            )
          );
          body.appendChild(steps);

          const jumpRow = el('div', 'btn-row');
          const goDashBtn = el('button', 'btn btn-primary btn-sm', 'الانتقال إلى لوحة التحكم');
          goDashBtn.type = 'button';
          goDashBtn.addEventListener('click', () => navigateToTab('dashboard'));

          const goSchedBtn = el('button', 'btn btn-secondary btn-sm', 'الانتقال إلى الصفحات والجدولة');
          goSchedBtn.type = 'button';
          goSchedBtn.addEventListener('click', () => navigateToTab('scheduler'));

          jumpRow.append(goDashBtn, goSchedBtn);
          body.appendChild(jumpRow);
        }
      )
    );

    // 5. Testing & Running Daily Automated Publishing
    wrap.appendChild(
      buildCollapsibleSection(
        'guide-sec-5',
        '05',
        'اختبار النشر وتشغيل النشر الآلي اليومي',
        'إرسال منشور تجريبي مباشر، تفعيل المحرك، جدولة المهام، ومراقبة السجلات',
        (body) => {
          const steps = el('ol', 'guide-steps-list');
          steps.append(
            buildStepItem(
              'إجراء «اختبار منشور تجريبي مباشر»:',
              'من تبويب «الصفحات والجدولة» اختر صفحتك المحفوظة في بطاقة «اختبار منشور تجريبي مباشر»، راجع نص الاختبار، ثم اضغط زر «اختبار منشور تجريبي مباشر». عند النجاح سيظهر رمز الاستجابة 200 ومعرّف المنشور (post_id) — افتح صفحتك على فيسبوك للتأكد من ظهور المنشور فعلياً.'
            ),
            buildStepItem(
              'تأكد من اعتماد النصوص في المكتبة:',
              'لا يقبل محرك النشر الآلي إلا النصوص التي تحمل حالة «موثق» من تبويب «مكتبة المحتوى» أو بعد مراجعتها في «المدقق الشرعي (ATHAR VERIFY)».'
            ),
            buildStepItem(
              'تفعيل محرك النشر الآلي على حالة «يعمل بانتظام»:',
              'تأكد من شريط «محرك النشر الآلي» في «لوحة التحكم» أو «الصفحات والجدولة» أن الحالة هي «يعمل بانتظام» (وإلا اضغط «تشغيل النشر» أو «تفعيل وضع يعمل بانتظام»).'
            ),
            buildStepItem(
              'إنشاء ومراجعة قواعد الجدولة في «طابور النشر الآلي»:',
              'من نموذج «إنشاء قاعدة جدولة جديدة للنشر الآلي» حدّد الصفحة، والمحتوى الموثق (أو «اختيار ذكي تلقائي»)، ونمط التكرار (نشر يومي، أذكار الصباح، أذكار المساء، أو سنن يوم الجمعة)، والموعد بتوقيت Asia/Aden، ثم اضغط «حفظ الجدولة في الخادم».'
            ),
            buildStepItem(
              'تشغيل المهام الفوري ومراقبة السجلات:',
              'اضغط «فحص وتشغيل المستحقات الآن» أو «تنفيذ الآن» بجانب أي مهمة في الطابور، وتابع تحوّل حالتها إلى «منشور». بعدها افتح تبويب «التحليلات والسجلات» لمراجعة السجل التفصيلي لكل منشور ومعرّف المنشور على فيسبوك.'
            )
          );
          body.appendChild(steps);

          const checklist = el('div', 'guide-checklist');
          [
            '✓ تسجيل الدخول بنجاح وظهور «متصل بالخادم السحابي»',
            '✓ حفظ اسم المساحة والفقيد وعبارة الإهداء في لوحة التحكم',
            '✓ ربط الصفحة بحالة «مرتبط حقيقي · جاهز للنشر» دون MOCK',
            '✓ نجاح المنشور التجريبي وظهور الحالة «منشور» في التحليلات والسجلات'
          ].forEach((txt) => {
            checklist.appendChild(el('div', 'guide-check-item', txt));
          });
          body.appendChild(checklist);

          const jumpRow = el('div', 'btn-row');
          const goSchedBtn = el('button', 'btn btn-primary btn-sm', 'فتح الصفحات والجدولة للاختبار');
          goSchedBtn.type = 'button';
          goSchedBtn.addEventListener('click', () => navigateToTab('scheduler'));

          const goAnalyticsBtn = el('button', 'btn btn-secondary btn-sm', 'مراجعة التحليلات والسجلات');
          goAnalyticsBtn.type = 'button';
          goAnalyticsBtn.addEventListener('click', () => navigateToTab('analytics'));

          jumpRow.append(goSchedBtn, goAnalyticsBtn);
          body.appendChild(jumpRow);
        }
      )
    );

    viewport.replaceChildren(wrap);
  }

  function renderActiveTab() {
    if (activeTab === 'dashboard') return renderDashboard();
    if (activeTab === 'library') return renderLibrary();
    if (activeTab === 'verifier') return renderVerifier();
    if (activeTab === 'cards') return renderCards();
    if (activeTab === 'scheduler') return renderScheduler();
    if (activeTab === 'analytics') return renderAnalytics();
    return renderGuide();
  }

  document.getElementById('nav-list').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-btn');
    if (!btn) return;
    navigateToTab(btn.dataset.tab);
  });

  // Sync active nav button highlight on initial load
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === activeTab);
  });

  apiInput.value = window.AtharApi.getApiBase();
  document.getElementById('save-api-btn').addEventListener('click', async () => {
    const saved = window.AtharApi.setApiBase(apiInput.value);
    apiInput.value = saved;
    syncAuthUI();
    if (!saved) {
      showToast('تم تفعيل وضع العرض المحلي');
      renderActiveTab();
      return;
    }
    try {
      await window.AtharApi.request('/api/v1/health');
      showToast('تم حفظ رابط الخادم والتحقق من الاتصال بنجاح');
    } catch (err) {
      showToast('تم حفظ الرابط، لكن تعذر الوصول للخادم: ' + err.message, true);
    }
    renderActiveTab();
  });

  openAuthBtn.addEventListener('click', () => authModal.classList.remove('hidden'));
  document.getElementById('close-auth-btn').addEventListener('click', () => authModal.classList.add('hidden'));

  logoutBtn.addEventListener('click', () => {
    window.AtharApi.clearSession();
    const localList = window.AtharApi.loadLocalWorkspaces();
    const localDemoBackup = window.AtharApi.loadWorkspaceBackup(window.AtharApi.demoState.workspace.id);
    if (localDemoBackup) {
      Object.assign(window.AtharApi.demoState.workspace, localDemoBackup);
    }
    workspaces = localList || [window.AtharApi.demoState.workspace];
    activeWorkspaceId = workspaces[0].id;
    populateWorkspaces();
    syncAuthUI();
    showToast('تم تسجيل الخروج بنجاح');
    renderActiveTab();
  });

  window.AtharApi.onUnauthorized(() => {
    workspaces = [window.AtharApi.demoState.workspace];
    activeWorkspaceId = window.AtharApi.demoState.workspace.id;
    populateWorkspaces();
    syncAuthUI();
  });

  async function handleAuth(isRegister) {
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const fullName = document.getElementById('auth-name').value.trim() || 'مشرف أثر';

    // Ensure API base URL from input is normalized and saved before authenticating
    const candidateBase = window.AtharApi.normalizeApiBase(apiInput.value || window.AtharApi.getApiBase());
    if (candidateBase) {
      window.AtharApi.setApiBase(candidateBase);
      apiInput.value = candidateBase;
    }

    const loginBtn = document.getElementById('login-submit-btn');
    const regBtn = document.getElementById('register-submit-btn');
    loginBtn.disabled = true;
    regBtn.disabled = true;

    try {
      const endpoint = isRegister ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body = isRegister ? { full_name: fullName, email, password } : { email, password };
      const res = await window.AtharApi.request(endpoint, { method: 'POST', body: JSON.stringify(body) });

      if (!res || !res.access_token) {
        throw new Error('لم يُرجع الخادم رمز المصادقة access_token');
      }

      const returnedWorkspaces = Array.isArray(res.workspaces) && res.workspaces.length > 0
        ? res.workspaces
        : workspaces;
      const selectedWsId = res.active_workspace_id || (returnedWorkspaces[0] && returnedWorkspaces[0].id) || activeWorkspaceId;

      window.AtharApi.setSession({
        access_token: res.access_token,
        user: res.user || { email, full_name: fullName },
        workspaces: returnedWorkspaces,
        active_workspace_id: selectedWsId
      });

      workspaces = returnedWorkspaces;
      activeWorkspaceId = selectedWsId;
      populateWorkspaces();
      syncAuthUI();
      authModal.classList.add('hidden');
      showToast('تم تسجيل الدخول والاتصال بالخادم السحابي بنجاح');
      await renderActiveTab();
    } catch (err) {
      showToast(err.message === 'NO_API_BASE' ? 'يرجى ضبط رابط الخادم أولاً' : err.message, true);
    } finally {
      loginBtn.disabled = false;
      regBtn.disabled = false;
    }
  }

  document.getElementById('auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    handleAuth(false);
  });
  document.getElementById('register-submit-btn').addEventListener('click', () => handleAuth(true));

  wsSelect.addEventListener('change', () => {
    activeWorkspaceId = wsSelect.value;
    window.AtharApi.setActiveWorkspaceId(activeWorkspaceId);
    renderActiveTab();
  });

  async function initApp() {
    const savedSession = window.AtharApi.getSession();
    if (savedSession && window.AtharApi.getApiBase()) {
      if (savedSession.workspaces.length > 0) {
        workspaces = savedSession.workspaces;
      }
      if (savedSession.activeWorkspaceId) {
        activeWorkspaceId = savedSession.activeWorkspaceId;
      }
      populateWorkspaces();
      syncAuthUI();

      try {
        const me = await window.AtharApi.request('/api/v1/auth/me');
        if (Array.isArray(me.workspaces) && me.workspaces.length > 0) {
          workspaces = me.workspaces;
          if (!workspaces.some((w) => w.id === activeWorkspaceId)) {
            activeWorkspaceId = workspaces[0].id;
          }
          window.AtharApi.setSession({
            access_token: savedSession.token,
            user: me.user || savedSession.user,
            workspaces: workspaces,
            active_workspace_id: activeWorkspaceId
          });
          populateWorkspaces();
          syncAuthUI();
        }
      } catch {
        // Unauthorized handler clears session if 401; network error retains offline/retry notice
      }
    } else {
      const localList = window.AtharApi.loadLocalWorkspaces();
      if (localList && localList.length > 0) {
        workspaces = localList.map((w) => Object.assign({}, w, window.AtharApi.loadWorkspaceBackup(w.id) || {}));
      } else {
        const localBackup = window.AtharApi.loadWorkspaceBackup(window.AtharApi.demoState.workspace.id);
        if (localBackup) {
          Object.assign(window.AtharApi.demoState.workspace, localBackup);
        }
        workspaces = [window.AtharApi.demoState.workspace];
      }
      const savedActiveId = localStorage.getItem('athar_active_workspace_id');
      if (savedActiveId && workspaces.some((w) => w.id === savedActiveId)) {
        activeWorkspaceId = savedActiveId;
      } else if (workspaces[0]) {
        activeWorkspaceId = workspaces[0].id;
      }
      populateWorkspaces();
      syncAuthUI();
    }

    const activeEl = document.activeElement;
    const isTypingInConnectForm = activeEl && activeEl.closest && activeEl.closest('#connect-page-form');
    if (!isTypingInConnectForm) {
      await renderActiveTab();
    }
  }

  initApp();
})();
