(function () {
  'use strict';

  const historyStack = [];
  const MAX_HISTORY = 50;
  let lastSavedUrl = '';
  let lastSaveTime = 0;

  function findDrawingCanvas() {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    if (!canvases.length) return null;
    canvases.sort((a, b) => (b.width * b.height) - (a.width * a.height));
    return canvases[0];
  }

  function saveSnapshot(canvas, force) {
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;
    const now = Date.now();
    if (!force && now - lastSaveTime < 250) return;

    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl && dataUrl !== lastSavedUrl) {
        historyStack.push(dataUrl);
        lastSavedUrl = dataUrl;
        lastSaveTime = now;
        if (historyStack.length > MAX_HISTORY) historyStack.shift();
      }
    } catch (_) {}
  }

  function restoreOneStep(canvas) {
    if (!canvas || historyStack.length < 2) return false;

    const currentUrl = canvas.toDataURL('image/png');
    if (historyStack[historyStack.length - 1] === currentUrl) {
      historyStack.pop();
    }

    const prevUrl = historyStack[historyStack.length - 1];
    if (!prevUrl) return false;

    lastSavedUrl = prevUrl;
    lastSaveTime = Date.now();

    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    const img = new Image();
    img.onload = function () {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = prevUrl;
    return true;
  }

  function bindCanvasAndEraser() {
    const canvas = findDrawingCanvas();
    if (canvas && !canvas.dataset.laithUndoHooked) {
      canvas.dataset.laithUndoHooked = '1';
      saveSnapshot(canvas, true);

      canvas.addEventListener('pointerdown', () => {
        saveSnapshot(canvas, true);
      }, true);

      ['pointerup', 'mouseup', 'touchend'].forEach(ev => {
        canvas.addEventListener(ev, () => {
          setTimeout(() => saveSnapshot(canvas, false), 120);
        }, true);
      });
    }

    const clearSketchBtn = document.getElementById('clearOrdSketchBtn');
    if (clearSketchBtn && !clearSketchBtn.dataset.laithClearStepHooked) {
      clearSketchBtn.dataset.laithClearStepHooked = '1';
      const handler = (e) => {
        const targetCanvas = findDrawingCanvas();
        if (!targetCanvas || historyStack.length < 2) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        restoreOneStep(targetCanvas);
      };
      ['pointerdown', 'touchstart', 'mousedown', 'click'].forEach(ev => {
        clearSketchBtn.addEventListener(ev, handler, true);
      });
    }
  }

  window.__laithBindCanvasAndEraser = bindCanvasAndEraser;
  bindCanvasAndEraser();
})();

(function () {
  'use strict';

  const VERSION_URL = './version.json';
  const STORAGE_KEY = 'allaith_erp_app_version';
  let bannerShown = false;

  function showUpdateBanner(newVer, note) {
    if (bannerShown) return;
    bannerShown = true;

    const bar = document.createElement('div');
    bar.id = 'laithUpdateBar';
    bar.style.cssText = 'position:fixed;bottom:16px;left:16px;right:16px;z-index:999999;background:#111827;color:#fff;border:1px solid #f59e0b;border-radius:12px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;box-shadow:0 10px 25px rgba(0,0,0,0.45);font-family:inherit;direction:rtl;';
    bar.innerHTML = `
      <div style="font-size:14px;line-height:1.4;">
        <strong style="color:#fbbf24;">🔄 يوجد تحديث جديد للبرنامج (${newVer})</strong>
        ${note ? `<div style="font-size:12px;color:#d1d5db;margin-top:2px;">${note}</div>` : ''}
      </div>
      <button id="laithUpdateNowBtn" style="background:#f59e0b;color:#111827;border:none;border-radius:8px;padding:8px 14px;font-weight:bold;cursor:pointer;white-space:nowrap;">تحديث الآن</button>
    `;
    document.body.appendChild(bar);

    document.getElementById('laithUpdateNowBtn').onclick = function () {
      localStorage.setItem(STORAGE_KEY, newVer);
      window.location.reload();
    };
  }

  async function checkForAppUpdate() {
    try {
      const res = await fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const latestVer = String(data.version || '').trim();
      if (!latestVer) return;

      const currentVer = localStorage.getItem(STORAGE_KEY);
      if (!currentVer) {
        localStorage.setItem(STORAGE_KEY, latestVer);
        return;
      }
      if (currentVer !== latestVer) {
        showUpdateBanner(latestVer, data.note || '');
      }
    } catch (_) {}
  }

  setTimeout(checkForAppUpdate, 5000);
  setInterval(checkForAppUpdate, 180000);
})();

(function () {
  'use strict';
  const manifestLink = document.getElementById('pwaManifestLink');
  if (manifestLink) manifestLink.setAttribute('href', './manifest.json');
  const appleIcon = document.getElementById('pwaAppleIcon');
  if (appleIcon) appleIcon.setAttribute('href', './IMG-20261209-WA0001.jpg');
})();

/* === حاسبة دوام العمال بالساعات والليرة السورية (متوافقة مع الحضور والطلعات الخارجية) === */
(function () {
  'use strict';

  function computeRangeHours(tIn, tOut) {
    const [h1, m1] = (tIn || '09:00').split(':').map(Number);
    const [h2, m2] = (tOut || '18:00').split(':').map(Number);
    if ([h1, m1, h2, m2].some(isNaN)) return 0;
    let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (mins < 0) mins += 1440;
    return Number((mins / 60).toFixed(2));
  }

  function getSelectedWorkerStartDate() {
    const startInp = document.getElementById('stStartDateInput');
    return startInp && startInp.value ? startInp.value : '';
  }

  function mountLaithWorkerCalc() {
    if (document.getElementById('laithWorkerCalcWidget')) return;

    const target =
      document.getElementById('payrollActionForm') ||
      Array.from(document.querySelectorAll('h2,h3,div,section')).find(el =>
        el.textContent && el.textContent.includes('بوابة العمال والعطل والغيابات')
      );
    if (!target) return;

    const wrap = document.createElement('div');
    wrap.id = 'laithWorkerCalcWidget';
    wrap.style.cssText =
      'margin:12px 0;padding:14px;border-radius:14px;background:#0b1220;border:1.5px solid #f59e0b;color:#f8fafc;direction:rtl;font-family:inherit;';

    wrap.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:6px;">
        <div style="font-weight:bold;color:#fbbf24;font-size:15px;">⏱️ حاسبة الدوام والطلعات السريعة (بالساعات والليرة السورية)</div>
        <div style="font-size:12px;color:#94a3b8;">حساب وتاريخ ووقت أوتوماتيكي</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;">
        <div>
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">الأسبوعية (ل.س)</label>
          <input id="lwcWeekly" type="number" value="700000" class="inp ltr" style="width:100%;" />
        </div>
        <div>
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">أيام الأسبوع</label>
          <input id="lwcDays" type="number" value="6" class="inp ltr" style="width:100%;" />
        </div>
        <div>
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">🕘 ساعة البداية (إجا / طلع)</label>
          <input id="lwcIn" type="time" value="09:00" class="inp ltr" style="width:100%;" />
        </div>
        <div>
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">🕕 ساعة النهاية (راح / رجع)</label>
          <input id="lwcOut" type="time" value="18:00" class="inp ltr" style="width:100%;" />
        </div>
      </div>

      <div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div id="lwcResult" style="font-size:14px;font-weight:bold;color:#34d399;"></div>
        <button id="lwcApplyBtn" type="button" style="background:#f59e0b;color:#020617;border:none;padding:8px 14px;border-radius:8px;font-weight:bold;cursor:pointer;">
          ⬇️ تعبئة بالفورم
        </button>
      </div>
    `;

    target.parentNode.insertBefore(wrap, target);

    const elWeekly = document.getElementById('lwcWeekly');
    const elDays = document.getElementById('lwcDays');
    const elIn = document.getElementById('lwcIn');
    const elOut = document.getElementById('lwcOut');
    const elRes = document.getElementById('lwcResult');
    const elBtn = document.getElementById('lwcApplyBtn');

    function calc() {
      const weekly = Number(elWeekly.value) || 0;
      const days = Math.max(1, Number(elDays.value) || 6);
      const hours = computeRangeHours(elIn.value, elOut.value);
      const dayPay = weekly / days;
      const hourPay = dayPay / 9;
      const total = Math.round(hours * hourPay);

      elRes.textContent = `المدة: ${hours} ساعة | قيمة الساعات: ${total.toLocaleString('en-US')} ل.س`;
      return { hours, total, tIn: elIn.value, tOut: elOut.value };
    }

    [elWeekly, elDays, elIn, elOut].forEach(el => {
      el.addEventListener('input', calc);
      el.addEventListener('change', calc);
    });

    elBtn.addEventListener('click', () => {
      const data = calc();
      const typeSel = document.getElementById('paTypeSelect');
      const currentType = typeSel ? typeSel.value : 'hours';
      const isOutPass = currentType === 'out_pass';

      const startInp = document.getElementById('paStartTimeInput');
      const endInp = document.getElementById('paEndTimeInput');
      const valInput = document.getElementById('paValueInput');
      const noteInput = document.getElementById('paNoteInput');

      if (typeSel && currentType !== 'out_pass') {
        typeSel.value = 'hours';
        typeSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (startInp) {
        startInp.value = data.tIn;
        startInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (endInp) {
        endInp.value = data.tOut;
        endInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (!isOutPass && valInput) {
        valInput.value = data.total;
        valInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (noteInput) {
        const stDate = getSelectedWorkerStartDate();
        const startNote = stDate ? ` • بدء العمل ${stDate}` : '';
        noteInput.value = isOutPass
          ? `طلعة ${data.hours} ساعة (من ${data.tIn} إلى ${data.tOut})${startNote}`
          : `دوام ${data.hours} ساعة (من ${data.tIn} إلى ${data.tOut})${startNote}`;
        noteInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    calc();
  }

  window.__laithMountWorkerCalc = mountLaithWorkerCalc;
  mountLaithWorkerCalc();
})();

/* === خيار "تحكم كامل (أدمن)" داخل فورم إضافة / تعديل عامل أو نجار + تهيئة حساب العامل عند الحفظ === */
(function () {
  'use strict';

  const BASE_ADMINS = ['أبو ليث', 'أبو قصي'];
  const CUSTOM_ADMINS_KEY = 'laith_custom_full_admins';
  const CUSTOM_CREDS_KEY = 'laith_custom_admin_creds';
  const WORKER_PROFILES_KEY = 'laith_worker_profiles_map';

  function getCustomAdmins() {
    try {
      const arr = JSON.parse(localStorage.getItem(CUSTOM_ADMINS_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function addCustomAdmin(name, phone, pass) {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    const list = getCustomAdmins();
    if (!list.includes(cleanName)) {
      list.push(cleanName);
      localStorage.setItem(CUSTOM_ADMINS_KEY, JSON.stringify(list));
    }
    if (phone || pass) {
      try {
        const creds = JSON.parse(localStorage.getItem(CUSTOM_CREDS_KEY) || '{}');
        creds[cleanName] = { phone: (phone || '').trim(), pass: pass || '' };
        localStorage.setItem(CUSTOM_CREDS_KEY, JSON.stringify(creds));
      } catch (_) {}
    }
  }

  function saveWorkerProfile(name, phone, weekly, startDate) {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    try {
      const map = JSON.parse(localStorage.getItem(WORKER_PROFILES_KEY) || '{}');
      map[cleanName] = {
        phone: (phone || '').trim(),
        weekly: Number(weekly) || 0,
        startDate: startDate || '',
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(WORKER_PROFILES_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function getAllAdmins() {
    return Array.from(new Set([...BASE_ADMINS, ...getCustomAdmins()]));
  }

  window.laithIsCurrentUserAdmin = function () {
    const admins = getAllAdmins();
    const savedUser = (localStorage.getItem('laith_saved_login_user') || '').trim();
    const topText = Array.from(document.querySelectorAll('header, nav, .topbar, .header, #currentUserBadge, .user-badge'))
      .map(el => el.textContent || '')
      .join(' ');
    const identity = `${savedUser} ${topText}`;
    return admins.some(name => name && identity.includes(name));
  };

  function getCurrentWorkerName() {
    const pill = document.querySelector('#currentUserBadge, .user-badge, [data-user-name]');
    return pill ? pill.textContent.trim() : '';
  }

  function unlockElement(el) {
    if (!el) return;
    el.hidden = false;
    if (el.style.display === 'none') el.style.display = '';
    if (el.style.visibility === 'hidden') el.style.visibility = 'visible';
    if (el.style.opacity === '0') el.style.opacity = '1';
    if ('disabled' in el && el.disabled && !el.dataset.laithKeepDisabled) {
      el.disabled = false;
    }
  }

  function unhideAdminControls() {
    const adminSelectors = [
      '#laithWorkerCalcWidget',
      '#payrollActionForm',
      '[data-admin-only]',
      '.admin-only',
      '.manager-only',
      '#payrollCards .card',
      '#payrollWorkersList > div',
      '.worker-card'
    ];
    document.querySelectorAll(adminSelectors.join(',')).forEach(unlockElement);

    document.querySelectorAll('button, [role="button"], a, section, .tab, .nav-item').forEach(el => {
      if (el.dataset.laithWorkerHidden === '1') {
        delete el.dataset.laithWorkerHidden;
        unlockElement(el);
      }
    });
  }

  function applyAccessRules() {
    const calcWidget = document.getElementById('laithWorkerCalcWidget');
    const actionForm = document.getElementById('payrollActionForm');
    const cards = document.querySelectorAll('#payrollCards .card, #payrollWorkersList > div, .worker-card');

    if (window.laithIsCurrentUserAdmin()) {
      unhideAdminControls();
      return;
    }

    if (calcWidget) {
      calcWidget.style.display = 'none';
      calcWidget.dataset.laithWorkerHidden = '1';
    }
    if (actionForm) {
      actionForm.style.display = 'none';
      actionForm.dataset.laithWorkerHidden = '1';
    }

    const myName = getCurrentWorkerName();
    if (myName) {
      cards.forEach(card => {
        const text = card.textContent || '';
        const shouldShow = text.includes(myName);
        card.style.display = shouldShow ? '' : 'none';
        if (!shouldShow) card.dataset.laithWorkerHidden = '1';
      });
    }
  }

  function findWorkerFormInputs() {
    const inputs = Array.from(document.querySelectorAll('input'));
    const nameInp = inputs.find(i =>
      (i.placeholder || '').includes('أبو عبده') ||
      (i.previousElementSibling && (i.previousElementSibling.textContent || '').includes('الاسم الكامل'))
    );
    const phoneInp = inputs.find(i =>
      (i.placeholder || '').includes('0933') ||
      (i.previousElementSibling && (i.previousElementSibling.textContent || '').includes('رقم الواتساب'))
    );
    const passInp = inputs.find(i =>
      (i.placeholder || '').includes('1111') ||
      (i.previousElementSibling && (i.previousElementSibling.textContent || '').includes('كلمة السر الخاصة به'))
    );
    const weeklyInp = inputs.find(i =>
      i.type === 'number' &&
      i.previousElementSibling &&
      (i.previousElementSibling.textContent || '').includes('أسبوع')
    );
    const startDateInp = document.getElementById('stStartDateInput') || inputs.find(i =>
      i.type === 'date' &&
      i.previousElementSibling &&
      (i.previousElementSibling.textContent || '').includes('تاريخ بدء العمل')
    );
    return { nameInp, phoneInp, passInp, weeklyInp, startDateInp };
  }

  function mountFullAdminCheckbox() {
    if (!document.getElementById('laithFullAdminToggleWrap')) {
      const permsHeading = Array.from(document.querySelectorAll('h2,h3,h4,div,label,p')).find(el =>
        el.children.length === 0 && (el.textContent || '').includes('الأقسام والصلاحيات المسموحة له')
      );
      if (permsHeading && permsHeading.parentElement) {
        const container = permsHeading.parentElement;
        const wrap = document.createElement('div');
        wrap.id = 'laithFullAdminToggleWrap';
        wrap.style.cssText =
          'margin-top:12px;padding:10px 12px;border-radius:10px;background:#1e1b0b;border:1.5px solid #f59e0b;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;';

        wrap.innerHTML = `
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:#fbbf24;font-weight:bold;font-size:14px;margin:0;">
            <input id="laithFullAdminCheckbox" type="checkbox" style="width:18px;height:18px;accent-color:#f59e0b;cursor:pointer;" />
            <span>⚡ تحكم كامل (أدمن)</span>
          </label>
          <span style="font-size:12px;color:#fcd34d;">يفعّل كل الصلاحيات ويمنح صلاحيات أدمن كاملة للشخص</span>
        `;

        container.appendChild(wrap);

        const chk = document.getElementById('laithFullAdminCheckbox');
        chk.addEventListener('change', () => {
          if (!chk.checked) return;
          const checkboxes = Array.from(container.querySelectorAll('input[type="checkbox"]')).filter(c => c !== chk);
          checkboxes.forEach(c => {
            if (!c.checked) {
              c.checked = true;
              c.dispatchEvent(new Event('change', { bubbles: true }));
            }
          });
        });
      }
    }

    const saveBtn = Array.from(document.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('حفظ بيانات العامل')
    );
    if (saveBtn && !saveBtn.dataset.laithAdminHook) {
      saveBtn.dataset.laithAdminHook = '1';
      saveBtn.addEventListener('click', () => {
        const { nameInp, phoneInp, passInp, weeklyInp, startDateInp } = findWorkerFormInputs();
        const wName = nameInp ? nameInp.value : '';
        const wPhone = phoneInp ? phoneInp.value : '';
        const wWeekly = weeklyInp ? weeklyInp.value : 0;
        const wStart = startDateInp ? startDateInp.value : '';
        saveWorkerProfile(wName, wPhone, wWeekly, wStart);

        const box = document.getElementById('laithFullAdminCheckbox');
        if (box && box.checked) {
          addCustomAdmin(wName, wPhone, passInp ? passInp.value : '');
        }
      });
    }
  }

  window.__laithSyncAccessAndAdminBox = function () {
    applyAccessRules();
    mountFullAdminCheckbox();
  };
  applyAccessRules();
  mountFullAdminCheckbox();
})();

/* === إخفاء شارة "واتساب المعمل" ورقمها عن واجهة الأقسام === */
(function () {
  'use strict';

  function hideWorkshopWhatsappBadge() {
    if (!document.body) return;
    document.querySelectorAll('a, button, div, span, p').forEach(el => {
      if (el.id === 'laithUpdateBar' || el.id === 'laithDetailedStatementBox' || el.id === 'laithBackBtn') return;
      const txt = (el.textContent || '').trim();
      if ((txt.includes('واتساب المعمل') || txt.includes('0936501473')) && txt.length < 70) {
        const target = el.closest('a, button') || el;
        target.style.setProperty('display', 'none', 'important');
        target.hidden = true;
      }
    });
  }

  window.__laithHideWaBadge = hideWorkshopWhatsappBadge;
  hideWorkshopWhatsappBadge();
})();

/* === زر "رجوع" مدمج بلا تغطية أي نص ولا يخرج من البرنامج نهائياً === */
(function () {
  'use strict';

  function isVis(el) {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && r.width > 0 && r.height > 0;
  }

  function stepBackInsideApp() {
    const visiblePopups = Array.from(document.querySelectorAll('[role="dialog"], .modal.show, .modal.open, .drawer.open'))
      .filter(isVis);

    if (visiblePopups.length > 0) {
      const topPopup = visiblePopups[visiblePopups.length - 1];
      const closeBtn = topPopup.querySelector('button[aria-label*="close"], button[aria-label*="إغلاق"], .close, [data-dismiss]');
      if (closeBtn && isVis(closeBtn)) {
        closeBtn.click();
        return;
      }
      topPopup.style.display = 'none';
      return;
    }

    const explicitClose = Array.from(document.querySelectorAll('button, [role="button"], a')).find(el => {
      if (el.id === 'laithBackBtn' || !isVis(el)) return false;
      const t = (el.textContent || '').trim();
      return t === '×' || t === '✕' || t === 'إغلاق' || t === 'عودة';
    });
    if (explicitClose) {
      explicitClose.click();
      return;
    }

    const homeBtn = Array.from(document.querySelectorAll('button, a')).find(el => {
      if (!isVis(el)) return false;
      const t = (el.textContent || '').trim();
      return t === 'الصفحة الرئيسية' || t.includes('الصفحة الرئيسية');
    });
    if (homeBtn) {
      homeBtn.click();
    }
  }

  function findTopToolbarContainer() {
    const homeBtn = Array.from(document.querySelectorAll('button, a')).find(el =>
      (el.textContent || '').trim().includes('الصفحة الرئيسية')
    );
    if (homeBtn && homeBtn.parentElement) {
      return { parent: homeBtn.parentElement, beforeEl: homeBtn.nextSibling };
    }
    return null;
  }

  function mountBackButton() {
    if (!document.body) return;
    let btn = document.getElementById('laithBackBtn');
    const toolbar = findTopToolbarContainer();

    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'laithBackBtn';
      btn.type = 'button';
      btn.textContent = '↩️ رجوع';

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        stepBackInsideApp();
      });
    }

    if (toolbar) {
      btn.style.cssText =
        'background:#1e293b;color:#fbbf24;border:1.5px solid #f59e0b;border-radius:10px;padding:6px 12px;font-weight:bold;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;';
      if (btn.parentElement !== toolbar.parent || btn.nextSibling !== toolbar.beforeEl) {
        toolbar.parent.insertBefore(btn, toolbar.beforeEl);
      }
    } else if (!btn.parentElement) {
      btn.style.cssText =
        'position:fixed;bottom:14px;left:14px;z-index:999990;background:#1e293b;color:#fbbf24;border:1.5px solid #f59e0b;border-radius:10px;padding:6px 11px;font-weight:bold;font-size:12px;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,0.4);font-family:inherit;';
      document.body.appendChild(btn);
    }
  }

  if (window.location.hash && window.location.hash.includes('laithNav')) {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (_) {}
  }

  window.__laithMountBackBtn = mountBackButton;
  mountBackButton();
})();

/* === كشف كامل باليوم والساعة + حساب وتاريخ أوتوماتيكي + عملة لكل حركة + إكرامية / منحة إضافية + مجال الساعات === */
(function () {
  'use strict';

  const CURRENCY_MAP_KEY = 'laith_worker_currency_map';
  const LOGS_MAP_KEY = 'laith_worker_statement_logs';

  function loadJson(key, fallback) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      return parsed ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function formatNowArabic() {
    const now = new Date();
    const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const dayName = days[now.getDay()];
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    let hours = now.getHours();
    const mins = String(now.getMinutes()).padStart(2, '0');
    const period = hours >= 12 ? 'م' : 'ص';
    hours = hours % 12 || 12;
    const hh = String(hours).padStart(2, '0');
    return {
      dayDate: `${dayName} ${yyyy}/${mm}/${dd}`,
      isoDate,
      time: `${hh}:${mins} ${period}`,
      full: `${dayName} ${yyyy}/${mm}/${dd} — ${hh}:${mins} ${period}`
    };
  }

  function formatIsoToArabicDayDate(isoDateStr) {
    if (!isoDateStr) return formatNowArabic().dayDate;
    const parts = String(isoDateStr).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(isoDateStr);
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const dayName = days[dt.getDay()] || '';
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${dayName} ${parts[0]}/${mm}/${dd}`;
  }

  function extractTimeRangeLabel(startTime, endTime, noteText) {
    if (startTime && endTime) {
      return ` (من ${startTime} إلى ${endTime})`;
    }
    const raw = String(noteText || '');
    const mFromTo = raw.match(/من\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)\s+إلى\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)/);
    if (mFromTo) {
      return ` (من ${mFromTo[1]} إلى ${mFromTo[2]})`;
    }
    const mInOut = raw.match(/إجا\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)\s*-\s*راح\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)/);
    if (mInOut) {
      return ` (من ${mInOut[1]} إلى ${mInOut[2]})`;
    }
    return '';
  }

  // إظهار (من ساعة ... إلى ساعة ...) داخل سطور نافذة كشف الحساب للعمال
  function enhanceModalStatementTimeRanges() {
    const card = document.getElementById('workerStatementCard');
    if (!card) return;
    card.querySelectorAll('div, span, strong').forEach(el => {
      if (el.dataset && el.dataset.laithRangeDone === '1') return;
      if (el.children.length > 0) return;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.includes('إلى ')) return;
      const mInOut = txt.match(/إجا\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)\s*-\s*راح\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)/);
      if (mInOut) {
        el.textContent = `${txt} (من ${mInOut[1]} إلى ${mInOut[2]})`;
        el.dataset.laithRangeDone = '1';
      }
    });
  }

  function syncFormDateAutomatically() {
    const stamp = formatNowArabic();
    document.querySelectorAll('input[type="date"]').forEach(inp => {
      if (inp.id === 'stStartDateInput') return;
      if (inp.dataset.laithUserPickedDate === '1') return;
      if (!inp.value) {
        inp.value = stamp.isoDate;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (!inp.dataset.laithPickHooked) {
        inp.dataset.laithPickHooked = '1';
        const markPicked = () => {
          if (inp.value) inp.dataset.laithUserPickedDate = '1';
        };
        inp.addEventListener('change', markPicked);
        inp.addEventListener('input', markPicked);
      }
    });
  }

  function ensureBonusOptionInMainSelect() {
    const typeSel = document.getElementById('paTypeSelect');
    if (!typeSel) return;
    const exists = Array.from(typeSel.options).some(opt => opt.value === 'bonus');
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = 'bonus';
      opt.textContent = '🎁 إكرامية / منحة إضافية';
      typeSel.appendChild(opt);
    }
  }

  function formatAmount(amount, currency) {
    const num = Number(amount) || 0;
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num).toLocaleString('en-US');
    return currency === 'SYP' ? `${sign}${abs} ل.س` : `${sign}$${abs}`;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const st = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && rect.width > 0 && rect.height > 0;
  }

  function isLoggedInAsAdmin() {
    if (typeof window.laithIsCurrentUserAdmin === 'function') {
      return window.laithIsCurrentUserAdmin();
    }
    const savedUser = (localStorage.getItem('laith_saved_login_user') || '').trim();
    return savedUser === 'أبو ليث' || savedUser === 'أبو قصي';
  }

  function findVisiblePersonalSection() {
    const loginSubmitBtn = Array.from(document.querySelectorAll('button')).find(
      b => (b.textContent || '').trim().includes('دخول إلى النظام') && isElementVisible(b)
    );
    if (loginSubmitBtn) return null;

    const heading = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,section')).find(el => {
      const txt = (el.textContent || '').trim();
      if (!txt.includes('حسابي وأجرتي الشخصية')) return false;
      if (txt.length > 250) return false;
      return isElementVisible(el);
    });
    if (!heading) return null;

    return { heading, scope: document.body };
  }

  function findWideCardAnchor(heading) {
    let cur = heading;
    for (let i = 0; i < 5 && cur && cur.parentElement; i++) {
      const rect = cur.getBoundingClientRect();
      if (rect.width >= window.innerWidth * 0.65 && cur.parentElement) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return heading.parentElement || heading;
  }

  function detectActiveAccountInfo(scope) {
    const rawLines = (scope.innerText || '')
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    let name = '';
    let phone = '';
    for (let i = 0; i < rawLines.length; i++) {
      if (/^09\d{8}$/.test(rawLines[i])) {
        phone = rawLines[i];
        name = rawLines[i - 1] || '';
        break;
      }
    }
    if (!name) {
      name = (localStorage.getItem('laith_saved_login_user') || '').trim();
    }
    return { name, phone, scope };
  }

  function getWorkerCurrency(workerName) {
    const map = loadJson(CURRENCY_MAP_KEY, {});
    return map[workerName] || 'SYP';
  }

  function setWorkerCurrency(workerName, currency) {
    if (!workerName) return;
    const map = loadJson(CURRENCY_MAP_KEY, {});
    map[workerName] = currency === 'USD' ? 'USD' : 'SYP';
    saveJson(CURRENCY_MAP_KEY, map);
  }

  function getWorkerLogs(workerName) {
    const logsMap = loadJson(LOGS_MAP_KEY, {});
    return Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
  }

  function addWorkerLog(workerName, entry) {
    if (!workerName) return;
    const logsMap = loadJson(LOGS_MAP_KEY, {});
    const list = Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
    const stamp = formatNowArabic();
    const rangeSuffix = extractTimeRangeLabel(entry.startTime, entry.endTime, entry.note);
    const baseType = entry.type || 'حركة مالية';
    const finalType = (rangeSuffix && !baseType.includes('من ')) ? `${baseType}${rangeSuffix}` : baseType;

    list.unshift({
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      dayDate: entry.dayDate || stamp.dayDate,
      time: entry.time || stamp.time,
      type: finalType,
      note: entry.note || '',
      amount: Number(entry.amount) || 0,
      currency: entry.currency || getWorkerCurrency(workerName)
    });
    logsMap[workerName] = list.slice(0, 200);
    saveJson(LOGS_MAP_KEY, logsMap);
  }

  function formatTotalsByCurrency(logs, baseCurrency) {
    const totals = logs.reduce((acc, item) => {
      const cur = item.currency || baseCurrency;
      acc[cur] = (acc[cur] || 0) + (Number(item.amount) || 0);
      return acc;
    }, {});

    const parts = [];
    if (totals.SYP !== undefined) parts.push(formatAmount(totals.SYP, 'SYP'));
    if (totals.USD !== undefined) parts.push(formatAmount(totals.USD, 'USD'));
    if (!parts.length) parts.push(formatAmount(0, baseCurrency));
    return parts.join(' | ');
  }

  function buildWhatsappText(info, currency, logs) {
    const stamp = formatNowArabic();
    const lines = [
      '📋 *كشف حساب وأجرة شخصية*',
      `*الاسم:* ${info.name}${info.phone ? ` | *الرقم:* ${info.phone}` : ''}`,
      `*العملة الأساسية:* ${currency === 'USD' ? 'دولار ($)' : 'ليرة سورية (ل.س)'}`,
      `*تاريخ الكشف:* ${stamp.full}`,
      '────────────────────'
    ];

    if (!logs.length) {
      lines.push('لا توجد حركات مسجلة بعد');
    } else {
      logs.forEach(item => {
        const cur = item.currency || currency;
        lines.push(`🕒 *${item.dayDate} — ${item.time}*`);
        lines.push(`• ${item.type}: *${formatAmount(item.amount, cur)}*${item.note ? ` (${item.note})` : ''}`);
      });
    }

    lines.push('────────────────────');
    lines.push(`💰 *الرصيد الصافي المتبقي:* *${formatTotalsByCurrency(logs, currency)}*`);
    lines.push('معمل الليث لتصنيع المفروشات — دمشق / جرمانا');
    return lines.join('\n');
  }

  function renderStatementWidget() {
    ensureBonusOptionInMainSelect();
    syncFormDateAutomatically();
    enhanceModalStatementTimeRanges();
    const found = findVisiblePersonalSection();
    const existingBox = document.getElementById('laithDetailedStatementBox');

    if (!found) {
      if (existingBox) existingBox.remove();
      return;
    }

    const info = detectActiveAccountInfo(found.scope);
    if (!info.name) {
      if (existingBox) existingBox.remove();
      return;
    }

    const anchor = findWideCardAnchor(found.heading);
    if (!anchor || !anchor.parentElement) {
      if (existingBox) existingBox.remove();
      return;
    }

    const canEdit = isLoggedInAsAdmin();
    const stamp = formatNowArabic();

    let box = existingBox;
    if (!box) {
      box = document.createElement('div');
      box.id = 'laithDetailedStatementBox';
      box.style.cssText =
        'margin-top:14px;padding:14px;border-radius:14px;background:#0b1220;border:1.5px solid #f59e0b;color:#f8fafc;direction:rtl;font-family:inherit;width:100%;box-sizing:border-box;';
    }

    if (box.parentElement !== anchor.parentElement || box.previousElementSibling !== anchor) {
      anchor.parentElement.insertBefore(box, anchor.nextSibling);
    }

    const currency = getWorkerCurrency(info.name);
    const logs = getWorkerLogs(info.name);

    const runByCur = { SYP: 0, USD: 0 };
    const rowsWithBalance = [...logs].reverse().map(item => {
      const cur = item.currency || currency;
      runByCur[cur] = (runByCur[cur] || 0) + (Number(item.amount) || 0);
      return {
        ...item,
        cur,
        balanceText: formatAmount(runByCur[cur], cur)
      };
    }).reverse();

    const rowsHtml = rowsWithBalance.length
      ? rowsWithBalance.map(r => {
          const amtNum = Number(r.amount) || 0;
          const amtColor = amtNum < 0 ? '#f87171' : '#34d399';
          return `
            <tr style="border-bottom:1px solid #1e293b;">
              <td style="padding:8px 6px;font-size:12px;color:#e2e8f0;white-space:nowrap;">${r.dayDate}</td>
              <td style="padding:8px 6px;font-size:12px;color:#fbbf24;white-space:nowrap;">${r.time}</td>
              <td style="padding:8px 6px;font-size:12px;color:#f8fafc;">${r.type}${r.note ? `<div style="font-size:11px;color:#94a3b8;">${r.note}</div>` : ''}</td>
              <td style="padding:8px 6px;font-size:12px;font-weight:bold;color:${amtColor};white-space:nowrap;">${formatAmount(amtNum, r.cur)}</td>
              <td style="padding:8px 6px;font-size:12px;font-weight:bold;color:#38bdf8;white-space:nowrap;">${r.balanceText}</td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="5" style="padding:12px;text-align:center;color:#94a3b8;font-size:13px;">لا توجد حركات مسجلة بعد</td></tr>`;

    const currencyControlsHtml = canEdit
      ? `
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="font-size:12px;color:#cbd5e1;">العملة الأساسية:</span>
          <button id="laithCurSypBtn" type="button" style="padding:6px 10px;border-radius:8px;border:1px solid #f59e0b;font-weight:bold;cursor:pointer;background:${currency === 'SYP' ? '#f59e0b' : '#0f172a'};color:${currency === 'SYP' ? '#020617' : '#fbbf24'};">ل.س</button>
          <button id="laithCurUsdBtn" type="button" style="padding:6px 10px;border-radius:8px;border:1px solid #f59e0b;font-weight:bold;cursor:pointer;background:${currency === 'USD' ? '#f59e0b' : '#0f172a'};color:${currency === 'USD' ? '#020617' : '#fbbf24'};">$</button>
        </div>
      `
      : `<div style="font-size:12px;color:#cbd5e1;background:#0f172a;padding:5px 10px;border-radius:8px;border:1px solid #334155;">العملة الأساسية: <strong>${currency === 'USD' ? '$' : 'ل.س'}</strong></div>`;

    const addControlsHtml = canEdit
      ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-bottom:12px;background:#020617;padding:10px;border-radius:10px;border:1px solid #1e293b;">
          <select id="laithLogType" class="inp" style="padding:7px;border-radius:8px;">
            <option value="إنجاز / قطعة">إنجاز / قطعة (+)</option>
            <option value="دوام / ساعات">دوام / ساعات (+)</option>
            <option value="إكرامية / منحة إضافية">🎁 إكرامية / منحة إضافية (+)</option>
            <option value="طلعة خارج المعمل">طلعة خارج المعمل (-)</option>
            <option value="سحب / دفعة">سحب / دفعة (-)</option>
            <option value="غياب / خصم">غياب / خصم (-)</option>
          </select>
          <select id="laithLogCurrency" class="inp" style="padding:7px;border-radius:8px;">
            <option value="SYP" ${currency === 'SYP' ? 'selected' : ''}>ليرة سورية (ل.س)</option>
            <option value="USD" ${currency === 'USD' ? 'selected' : ''}>دولار ($)</option>
          </select>
          <input id="laithLogAmount" type="number" step="any" placeholder="المبلغ / القيمة (مثال 50000 أو 100)" class="inp ltr" style="padding:7px;border-radius:8px;" />
          <input id="laithLogNote" type="text" placeholder="ملاحظة الحركة (مثلاً من 09:00 إلى 15:30)" class="inp" style="padding:7px;border-radius:8px;" />
          <button id="laithAddLogBtn" type="button" style="background:#10b981;color:#020617;border:none;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer;">+ تسجيل أوتوماتيكي (${stamp.time})</button>
        </div>
      `
      : `<div style="margin-bottom:10px;font-size:12px;color:#94a3b8;">🔒 عرض كشف الحساب الخاص بك فقط (إضافة وتعديل الحركات متاحة للإدارة فقط)</div>`;

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        <div>
          <div style="font-weight:bold;color:#fbbf24;font-size:15px;">📑 الكشف التفصيلي باليوم والساعة (${info.name})</div>
          <div style="font-size:12px;color:#94a3b8;">الرصيد الصافي المحدّث تلقائياً: <strong style="color:#38bdf8;">${formatTotalsByCurrency(logs, currency)}</strong> • ${stamp.dayDate}</div>
        </div>
        ${currencyControlsHtml}
      </div>

      ${addControlsHtml}

      <div style="overflow-x:auto;">
        <table style="width:100%;border-collapse:collapse;text-align:right;">
          <thead>
            <tr style="background:#020617;color:#fbbf24;font-size:12px;border-bottom:1px solid #334155;">
              <th style="padding:8px 6px;">اليوم والتاريخ</th>
              <th style="padding:8px 6px;">الساعة</th>
              <th style="padding:8px 6px;">البيان / الحركة</th>
              <th style="padding:8px 6px;">القيمة</th>
              <th style="padding:8px 6px;">الرصيد</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <button id="laithCopyWaBtn" type="button" style="background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer;">📋 نسخ نص الكشف</button>
        <button id="laithSendWaBtn" type="button" style="background:#22c55e;color:#020617;border:none;border-radius:8px;padding:8px 14px;font-weight:bold;cursor:pointer;">📲 إرسال الكشف على الواتساب</button>
      </div>
    `;

    if (canEdit) {
      document.getElementById('laithCurSypBtn').onclick = () => {
        setWorkerCurrency(info.name, 'SYP');
        renderStatementWidget();
      };
      document.getElementById('laithCurUsdBtn').onclick = () => {
        setWorkerCurrency(info.name, 'USD');
        renderStatementWidget();
      };
      document.getElementById('laithAddLogBtn').onclick = () => {
        const typeVal = document.getElementById('laithLogType').value;
        const entryCur = document.getElementById('laithLogCurrency').value === 'USD' ? 'USD' : 'SYP';
        const rawAmt = Number(document.getElementById('laithLogAmount').value) || 0;
        const noteVal = (document.getElementById('laithLogNote').value || '').trim();
        const pickedDateInp = document.getElementById('paDateInput');
        const chosenArabicDate = pickedDateInp && pickedDateInp.value
          ? formatIsoToArabicDayDate(pickedDateInp.value)
          : stamp.dayDate;
        if (!rawAmt) return;
        const isDeduction = typeVal.includes('سحب') || typeVal.includes('غياب') || typeVal.includes('طلعة');
        const signedAmt = isDeduction ? -Math.abs(rawAmt) : Math.abs(rawAmt);
        addWorkerLog(info.name, {
          dayDate: chosenArabicDate,
          type: typeVal,
          note: noteVal,
          amount: signedAmt,
          currency: entryCur
        });
        renderStatementWidget();
      };
    }

    const waText = buildWhatsappText(info, currency, logs);
    document.getElementById('laithCopyWaBtn').onclick = () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(waText).catch(() => {});
      }
    };
    document.getElementById('laithSendWaBtn').onclick = () => {
      const phoneClean = (info.phone || '').replace(/[^\d]/g, '');
      const url = phoneClean
        ? `https://wa.me/${phoneClean}?text=${encodeURIComponent(waText)}`
        : `https://wa.me/?text=${encodeURIComponent(waText)}`;
      window.open(url, '_blank');
    };
  }

  function hookPayrollFormSubmissions() {
    const form = document.getElementById('payrollActionForm');
    if (!form || form.dataset.laithLogHooked) return;
    form.dataset.laithLogHooked = '1';

    form.addEventListener('submit', () => {
      if (!isLoggedInAsAdmin()) return;
      const found = findVisiblePersonalSection();
      if (!found) return;
      const info = detectActiveAccountInfo(found.scope);
      const valInput = document.getElementById('paValueInput');
      const noteInput = document.getElementById('paNoteInput');
      const typeSel = document.getElementById('paTypeSelect');
      const startInp = document.getElementById('paStartTimeInput');
      const endInp = document.getElementById('paEndTimeInput');
      const pickedDateInp = document.getElementById('paDateInput');

      const typeVal = typeSel ? typeSel.value : '';
      let numVal = Number(valInput && valInput.value) || 0;
      if (!numVal && (typeVal === 'hours' || typeVal === 'out_pass') && startInp && endInp) {
        numVal = computeRangeHours(startInp.value, endInp.value);
      }
      if (!numVal) return;

      const typeText = typeSel && typeSel.options[typeSel.selectedIndex]
        ? typeSel.options[typeSel.selectedIndex].text.trim()
        : 'حركة دوام / أجر';
      const isNegative = /خصم|غياب|سحب|تسكير|دفعة|طلعة/.test(typeText);
      const chosenArabicDate = pickedDateInp && pickedDateInp.value
        ? formatIsoToArabicDayDate(pickedDateInp.value)
        : formatNowArabic().dayDate;
      const noteStr = noteInput ? noteInput.value.trim() : '';
      const sTime = startInp ? startInp.value : '';
      const eTime = endInp ? endInp.value : '';

      addWorkerLog(info.name, {
        dayDate: chosenArabicDate,
        type: typeText,
        note: noteStr,
        startTime: sTime,
        endTime: eTime,
        amount: isNegative ? -Math.abs(numVal) : Math.abs(numVal),
        currency: getWorkerCurrency(info.name)
      });
      setTimeout(renderStatementWidget, 150);
    }, true);
  }

  window.__laithRefreshStatementAndHooks = function () {
    hookPayrollFormSubmissions();
    renderStatementWidget();
  };
  hookPayrollFormSubmissions();
  renderStatementWidget();
})();

/* === حفظ الاسم وكلمة السر محلياً (مع دعم لوحة الأرقام وتغيير النص) === */
(function () {
  'use strict';
  const STORAGE_KEY_USER = 'laith_saved_login_user';
  const STORAGE_KEY_PASS = 'laith_saved_login_pass';

  function updateRememberLabel() {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue && node.nodeValue.includes('حفظ الاسم فقط')) {
        node.nodeValue = node.nodeValue.replace('حفظ الاسم فقط', 'حفظ الاسم وكلمة السر');
      }
    }
  }

  function findInputs() {
    const userInp = document.querySelector('#loginUser, #loginName, input[placeholder*="أبو ليث"], input[type="text"]');
    const passInp = document.querySelector('#loginPass, #loginPin, #loginPassword, input[type="password"], input[placeholder*="كلمة السر"]');
    return { userInp, passInp };
  }

  function setupAutoFillLogin() {
    updateRememberLabel();
    const { userInp, passInp } = findInputs();
    if (!userInp || !passInp) return;

    if (!passInp.dataset.autoFilled) {
      const savedUser = localStorage.getItem(STORAGE_KEY_USER);
      const savedPass = localStorage.getItem(STORAGE_KEY_PASS);
      if (savedUser) {
        userInp.value = savedUser;
        userInp.dispatchEvent(new Event('input', { bubbles: true }));
        userInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (savedPass) {
        passInp.value = savedPass;
        passInp.dispatchEvent(new Event('input', { bubbles: true }));
        passInp.dispatchEvent(new Event('change', { bubbles: true }));
      }
      passInp.dataset.autoFilled = '1';
    }

    const saveNow = () => {
      if (userInp.value) localStorage.setItem(STORAGE_KEY_USER, userInp.value.trim());
      if (passInp.value) localStorage.setItem(STORAGE_KEY_PASS, passInp.value);
    };

    if (!passInp.dataset.saveBound) {
      passInp.dataset.saveBound = '1';
      userInp.addEventListener('input', saveNow);
      passInp.addEventListener('input', saveNow);
    }

    document.querySelectorAll('button').forEach(btn => {
      if (btn.dataset.laithBtnBound) return;
      const txt = (btn.textContent || '').trim();
      if (txt.includes('دخول إلى النظام') || /^[0-9]$/.test(txt) || txt.includes('مسح')) {
        btn.dataset.laithBtnBound = '1';
        btn.addEventListener('click', () => setTimeout(saveNow, 150));
      }
    });
  }

  window.__laithSetupAutoFillLogin = setupAutoFillLogin;
  setupAutoFillLogin();
})();

/* === منسّق استجابة خفيف يعتمد على المراقبة ومؤقت بطيء (كل 2500ms) === */
(function () {
  'use strict';
  let debounceTimer = null;

  function runFastLightSync() {
    try {
      if (typeof window.__laithBindCanvasAndEraser === 'function') window.__laithBindCanvasAndEraser();
      if (typeof window.__laithMountWorkerCalc === 'function') window.__laithMountWorkerCalc();
      if (typeof window.__laithSyncAccessAndAdminBox === 'function') window.__laithSyncAccessAndAdminBox();
      if (typeof window.__laithHideWaBadge === 'function') window.__laithHideWaBadge();
      if (typeof window.__laithMountBackBtn === 'function') window.__laithMountBackBtn();
      if (typeof window.__laithRefreshStatementAndHooks === 'function') window.__laithRefreshStatementAndHooks();
      if (typeof window.__laithSetupAutoFillLogin === 'function') window.__laithSetupAutoFillLogin();
    } catch (_) {}
  }

  function scheduleFastSync() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runFastLightSync, 140);
  }

  if (document.body && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.target && m.target.id === 'laithDetailedStatementBox') return;
      }
      scheduleFastSync();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  setInterval(runFastLightSync, 2500);
})();
