/* === التراجع عن الرسم على اللوحة === */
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

/* === فحص التحديثات مرة واحدة عند الفتح === */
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
})();

(function () {
  'use strict';
  const manifestLink = document.getElementById('pwaManifestLink');
  if (manifestLink) manifestLink.setAttribute('href', './manifest.json');
  const appleIcon = document.getElementById('pwaAppleIcon');
  if (appleIcon) appleIcon.setAttribute('href', './IMG-20261209-WA0001.jpg');
})();

/* === حاسبة دوام العمال بالساعات والليرة السورية === */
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

/* === خيار "تحكم كامل (أدمن)" داخل فورم إضافة / تعديل عامل أو نجار === */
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
      if (el.dataset.laithWaHidden === '1') return;
      const txt = (el.textContent || '').trim();
      if ((txt.includes('واتساب المعمل') || txt.includes('0936501473')) && txt.length < 70) {
        const target = el.closest('a, button') || el;
        target.style.setProperty('display', 'none', 'important');
        target.hidden = true;
        target.dataset.laithWaHidden = '1';
      }
    });
  }

  window.__laithHideWaBadge = hideWorkshopWhatsappBadge;
  hideWorkshopWhatsappBadge();
})();

/* === زر "رجوع" مدمج داخل شريط الأدوات === */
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

/* === كشف كامل باليوم والساعة + إكرامية / منحة إضافية + ثبات التاريخ === */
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
        const [h1, m1] = (startInp.value || '09:00').split(':').map(Number);
        const [h2, m2] = (endInp.value || '18:00').split(':').map(Number);
        if (![h1, m1, h2, m2].some(isNaN)) {
          let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
          if (mins < 0) mins += 1440;
          numVal = Number((mins / 60).toFixed(2));
        }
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

/* === حفظ الاسم وكلمة السر محلياً === */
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

/* === تعديل سطور الكشف + فترة الدوام + تعديل أرقام الحساب + زر حذف === */
(function () {
  'use strict';

  const CURRENCY_MAP_KEY = 'laith_worker_currency_map';
  const LOGS_MAP_KEY = 'laith_worker_statement_logs';

  function loadJson(key, fallback) {
    try {
      const p = JSON.parse(localStorage.getItem(key) || 'null');
      return p ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function toEnDigits(str) {
    return String(str || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }

  function parseClockToMins(timeStr) {
    const cleaned = toEnDigits(timeStr).trim();
    const isPm = /م|pm/i.test(cleaned);
    const isAm = /ص|am/i.test(cleaned);
    const m = cleaned.match(/(\d{1,2}):(\d{2})/);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min)) return null;
    if (isPm && h < 12) h += 12;
    if (isAm && h === 12) h = 0;
    return h * 60 + min;
  }

  function minsToHhMm(totalMins) {
    const wrapped = ((totalMins % 1440) + 1440) % 1440;
    return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
  }

  function extractTimeRange(txt) {
    const norm = toEnDigits(txt);
    const m1 = norm.match(/من\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)\s+إلى\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)/);
    if (m1) return `من ${m1[1].trim()} إلى ${m1[2].trim()}`;

    const m2 = norm.match(/إجا\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)\s*-\s*راح\s+(\d{1,2}:\d{2}(?:\s*(?:ص|م))?)/);
    if (m2) return `من ${m2[1].trim()} إلى ${m2[2].trim()}`;

    const hrsM = norm.match(/(\d+(?:\.\d+)?)\s*س/);
    const stampM = norm.match(/-\s*(\d{1,2}:\d{2}\s*(?:ص|م))/);
    if (hrsM && stampM) {
      const hVal = parseFloat(hrsM[1]);
      const endM = parseClockToMins(stampM[1]);
      if (!isNaN(hVal) && hVal > 0 && endM !== null) {
        return `من ${minsToHhMm(endM - Math.round(hVal * 60))} إلى ${minsToHhMm(endM)}`;
      }
    }
    return '';
  }

  function extractNumber(txt) {
    const norm = toEnDigits(txt).replace(/,/g, '');
    const m = norm.match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }

  function formatMoney(num, cur) {
    const v = Number(num) || 0;
    const sign = v < 0 ? '-' : '';
    const abs = Math.abs(v).toLocaleString('en-US');
    return cur === 'USD' ? `${sign}$${abs}` : `${sign}${abs} ل.س`;
  }

  function getWorkerNameFromModal(card) {
    const h3 = card.querySelector('h3');
    const raw = h3 ? (h3.textContent || '') : '';
    const m = raw.match(/كشف حساب\s*:\s*(.+)/);
    return m ? m[1].trim() : raw.replace(/📄|كشف حساب|:/g, '').trim();
  }

  function getWorkerCur(name) {
    const map = loadJson(CURRENCY_MAP_KEY, {});
    return map[name] || 'SYP';
  }

  function refreshSummaryNumbers(card, workerName) {
    const logsMap = loadJson(LOGS_MAP_KEY, {});
    const logs = Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
    if (!logs.length) return;

    const cur = getWorkerCur(workerName);
    let earned = 0;
    let deduct = 0;
    logs.forEach(item => {
      const val = Number(item.amount) || 0;
      if (val >= 0) earned += val;
      else deduct += Math.abs(val);
    });
    const net = earned - deduct;

    card.querySelectorAll('div, span, strong').forEach(el => {
      if (el.children.length > 0) return;
      const t = (el.textContent || '').trim();
      if (t.includes('المستحق الكلي')) {
        el.textContent = `المستحق الكلي: +${formatMoney(earned, cur)}`;
      } else if (t.includes('الخصومات والدفعات')) {
        el.textContent = `الخصومات والدفعات: -${formatMoney(deduct, cur)}`;
      } else if ((t.includes('ل.س') || t.includes('$')) && el.parentElement && (el.parentElement.textContent || '').includes('الرصيد الصافي المتبقي')) {
        el.textContent = formatMoney(net, cur);
      }
    });
  }

  function openAccountEditor(card, workerName) {
    const oldBox = document.getElementById('laithDirectAccountEditor');
    if (oldBox) {
      oldBox.remove();
      return;
    }

    const logsMap = loadJson(LOGS_MAP_KEY, {});
    const logs = Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
    const cur = getWorkerCur(workerName);

    let earned = 0;
    let deduct = 0;
    if (logs.length) {
      logs.forEach(x => {
        const v = Number(x.amount) || 0;
        if (v >= 0) earned += v;
        else deduct += Math.abs(v);
      });
    } else {
      card.querySelectorAll('div, span, strong').forEach(el => {
        if (el.children.length > 0) return;
        const t = (el.textContent || '').trim();
        if (t.includes('المستحق الكلي')) earned = Math.abs(extractNumber(t));
        else if (t.includes('الخصومات والدفعات')) deduct = Math.abs(extractNumber(t));
      });
    }
    const net = earned - deduct;

    const box = document.createElement('div');
    box.id = 'laithDirectAccountEditor';
    box.style.cssText =
      'padding:12px;border-radius:12px;background:#080d18;border:1.5px solid #fbbf24;color:#f8fafc;direction:rtl;display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:8px 0;';

    box.innerHTML = `
      <div>
        <label style="display:block;font-size:11px;color:#34d399;margin-bottom:3px;">المستحق الكلي (+)</label>
        <input id="ldeEarned" type="number" step="any" value="${earned}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#fda4af;margin-bottom:3px;">الخصومات والدفعات</label>
        <input id="ldeDeduct" type="number" step="any" value="${deduct}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#38bdf8;margin-bottom:3px;">الرصيد الصافي المتبقي</label>
        <input id="ldeNet" type="number" step="any" value="${net}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;">
        <button id="ldeCancel" type="button" class="btn btn-xs btn-ghost">إلغاء</button>
        <button id="ldeSave" type="button" class="btn btn-xs btn-gold">✓ حفظ أرقام الحساب</button>
      </div>
    `;

    card.insertBefore(box, card.firstChild.nextSibling || null);

    const elE = document.getElementById('ldeEarned');
    const elD = document.getElementById('ldeDeduct');
    const elN = document.getElementById('ldeNet');

    elE.addEventListener('input', () => {
      elN.value = (Number(elE.value) || 0) - Math.abs(Number(elD.value) || 0);
    });
    elD.addEventListener('input', () => {
      elN.value = (Number(elE.value) || 0) - Math.abs(Number(elD.value) || 0);
    });
    elN.addEventListener('input', () => {
      elE.value = (Number(elN.value) || 0) + Math.abs(Number(elD.value) || 0);
    });

    document.getElementById('ldeCancel').onclick = () => box.remove();
    document.getElementById('ldeSave').onclick = () => {
      const nextE = Number(elE.value) || 0;
      const nextD = Math.abs(Number(elD.value) || 0);
      logsMap[workerName] = [];
      if (nextE !== 0) {
        logsMap[workerName].push({
          id: 'E_' + Date.now(),
          dayDate: 'تعديل حساب',
          time: '',
          type: 'تعديل المستحق الكلي',
          note: '',
          amount: nextE,
          currency: cur
        });
      }
      if (nextD !== 0) {
        logsMap[workerName].push({
          id: 'D_' + (Date.now() + 1),
          dayDate: 'تعديل حساب',
          time: '',
          type: 'تعديل الخصومات والدفعات',
          note: '',
          amount: -nextD,
          currency: cur
        });
      }
      saveJson(LOGS_MAP_KEY, logsMap);
      box.remove();
      runStatementFix(true);
    };
  }

  function openSingleRowEditor(card, workerName, rowEl, logId, initLabel, initAmt) {
    const oldBox = document.getElementById('laithDirectRowEditor');
    if (oldBox) oldBox.remove();

    const logsMap = loadJson(LOGS_MAP_KEY, {});
    const list = Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
    const idx = list.findIndex(x => x.id === logId);
    const cur = getWorkerCur(workerName);

    const base = idx >= 0 ? list[idx] : {
      id: logId,
      dayDate: '',
      time: '',
      type: initLabel,
      note: '',
      amount: initAmt,
      currency: cur
    };

    const rangeStr = extractTimeRange(`${base.type || ''} ${base.note || ''} ${initLabel || ''}`);
    const rangeMatch = rangeStr.match(/من\s+([^\s]+)\s+إلى\s+([^\s]+)/);

    const box = document.createElement('div');
    box.id = 'laithDirectRowEditor';
    box.style.cssText =
      'margin:6px 0;padding:10px;border-radius:12px;background:#090e1a;border:1.5px solid #38bdf8;color:#f8fafc;direction:rtl;display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:8px;';

    box.innerHTML = `
      <div>
        <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:3px;">الحركة / البيان</label>
        <input id="ldreType" type="text" value="${String(base.type || initLabel).replace(/"/g, '&quot;')}" class="inp" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:3px;">القيمة / المبلغ</label>
        <input id="ldreAmt" type="number" step="any" value="${Number(base.amount ?? initAmt) || 0}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:3px;">من ساعة</label>
        <input id="ldreFrom" type="text" placeholder="09:00" value="${rangeMatch ? rangeMatch[1] : ''}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:3px;">إلى ساعة</label>
        <input id="ldreTo" type="text" placeholder="15:30" value="${rangeMatch ? rangeMatch[2] : ''}" class="inp ltr" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div>
        <label style="display:block;font-size:11px;color:#94a3b8;margin-bottom:3px;">ملاحظة</label>
        <input id="ldreNote" type="text" value="${String(base.note || '').replace(/"/g, '&quot;')}" class="inp" style="padding:6px 8px;font-size:12px;" />
      </div>
      <div style="grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <button id="ldreDelete" type="button" class="btn btn-xs" style="background:#7f1d1d;color:#fecaca;border:1px solid #ef4444;">🗑️ حذف</button>
        <div style="display:flex;gap:8px;">
          <button id="ldreCancel" type="button" class="btn btn-xs btn-ghost">إلغاء</button>
          <button id="ldreSave" type="button" class="btn btn-xs btn-emerald">✓ حفظ التعديل</button>
        </div>
      </div>
    `;

    rowEl.insertAdjacentElement('afterend', box);

    document.getElementById('ldreCancel').onclick = () => box.remove();

    document.getElementById('ldreDelete').onclick = () => {
      if (idx >= 0) {
        list.splice(idx, 1);
      }
      const hiddenKey = 'laith_hidden_stmt_rows_' + workerName;
      const hiddenArr = loadJson(hiddenKey, []);
      const cleanSignature = String(initLabel || '').replace(/\s*[•|]\s*من\s+[^\s]+\s+إلى\s+[^\s]+/g, '').trim();
      if (cleanSignature && !hiddenArr.includes(cleanSignature)) {
        hiddenArr.push(cleanSignature);
        saveJson(hiddenKey, hiddenArr);
      }
      logsMap[workerName] = list;
      saveJson(LOGS_MAP_KEY, logsMap);
      rowEl.style.display = 'none';
      box.remove();
      runStatementFix(true);
    };

    document.getElementById('ldreSave').onclick = () => {
      let tVal = document.getElementById('ldreType').value.trim() || 'حركة';
      const aVal = Number(document.getElementById('ldreAmt').value) || 0;
      const fromVal = document.getElementById('ldreFrom').value.trim();
      const toVal = document.getElementById('ldreTo').value.trim();
      const nVal = document.getElementById('ldreNote').value.trim();

      tVal = tVal.replace(/\s*[•|]\s*من\s+[^\s]+\s+إلى\s+[^\s]+/g, '').trim();
      if (fromVal && toVal) {
        tVal = `${tVal} • من ${fromVal} إلى ${toVal}`;
      }

      const nextEntry = {
        ...base,
        type: tVal,
        amount: aVal,
        note: nVal,
        currency: cur
      };

      if (idx >= 0) list[idx] = nextEntry;
      else list.unshift(nextEntry);

      logsMap[workerName] = list;
      saveJson(LOGS_MAP_KEY, logsMap);
      box.remove();
      runStatementFix(true);
    };
  }

  function runStatementFix(forceReapply) {
    const card = document.getElementById('workerStatementCard');
    if (!card) return;
    const workerName = getWorkerNameFromModal(card);
    if (!workerName) return;

    const closeBtn = document.getElementById('closeWorkerStatementBtn');
    if (closeBtn && closeBtn.parentElement && !document.getElementById('laithDirectEditAccBtn')) {
      const btn = document.createElement('button');
      btn.id = 'laithDirectEditAccBtn';
      btn.type = 'button';
      btn.className = 'btn btn-xs btn-sky';
      btn.textContent = '✏️ تعديل أرقام الحساب';
      btn.onclick = () => openAccountEditor(card, workerName);
      closeBtn.parentElement.insertBefore(btn, closeBtn);
    }

    const logsMap = loadJson(LOGS_MAP_KEY, {});
    const savedList = Array.isArray(logsMap[workerName]) ? logsMap[workerName] : [];
    const hiddenRows = loadJson('laith_hidden_stmt_rows_' + workerName, []);

    const candidates = Array.from(card.querySelectorAll('div')).filter(el => {
      if (el === card) return false;
      if (el.id === 'laithDirectAccountEditor' || el.id === 'laithDirectRowEditor') return false;
      if (el.closest('#laithDirectAccountEditor') || el.closest('#laithDirectRowEditor')) return false;
      const txt = (el.textContent || '').trim();
      const hasMoney = /(?:ل\.س|\$)/.test(txt);
      const isSummary = txt.includes('المستحق الكلي') || txt.includes('الخصومات والدفعات') || txt.includes('الرصيد الصافي المتبقي') || txt.includes('أيام الدوام الكاملة') || txt.includes('مجموع الساعات');
      const hasNestedRow = Array.from(el.children).some(ch => ch.tagName === 'DIV' && /(?:ل\.س|\$)/.test(ch.textContent || ''));
      return hasMoney && !isSummary && !hasNestedRow;
    });

    candidates.forEach((rowEl, i) => {
      const fullTxt = (rowEl.textContent || '').trim();
      const isHidden = hiddenRows.some(h => h && fullTxt.includes(h));
      if (isHidden) {
        rowEl.style.display = 'none';
        return;
      }

      if (!forceReapply && rowEl.dataset.laithFixedRow === '1') return;
      rowEl.dataset.laithFixedRow = '1';

      const rangeStr = extractTimeRange(fullTxt);
      const matched = savedList[i] || savedList.find(x => x.type && fullTxt.includes(String(x.type).split('•')[0].trim()));

      const targetTextNode = Array.from(rowEl.querySelectorAll('span, div, p')).find(n => {
        if (n.children.length > 0) return false;
        const t = (n.textContent || '').trim();
        return t.length > 3 && !/(?:ل\.س|\$)/.test(t);
      }) || rowEl.firstElementChild;

      if (targetTextNode && targetTextNode.children.length === 0) {
        let baseLabel = matched ? matched.type : (targetTextNode.textContent || '').trim();
        if (rangeStr && !baseLabel.includes(rangeStr)) {
          baseLabel = `${baseLabel} • ${rangeStr}`;
        }
        targetTextNode.textContent = baseLabel;
      }

      if (!rowEl.querySelector('[data-laith-row-edit="1"]')) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.dataset.laithRowEdit = '1';
        editBtn.className = 'btn btn-xs btn-ghost';
        editBtn.style.cssText = 'padding:2px 7px;font-size:11px;border-color:#38bdf8;color:#7dd3fc;margin-right:6px;';
        editBtn.textContent = '✏️';
        editBtn.title = 'تعديل هذا السطر';
        const rowId = matched ? matched.id : ('ROW_' + i);
        const initLbl = matched ? matched.type : fullTxt;
        const initAmt = matched ? matched.amount : extractNumber(fullTxt);

        editBtn.onclick = (ev) => {
          ev.stopPropagation();
          openSingleRowEditor(card, workerName, rowEl, rowId, initLbl, initAmt);
        };
        rowEl.appendChild(editBtn);
      }
    });

    refreshSummaryNumbers(card, workerName);
  }

  const prev = window.__laithRefreshStatementAndHooks;
  window.__laithRefreshStatementAndHooks = function () {
    if (typeof prev === 'function') prev();
    runStatementFix(false);
  };

  window.__laithRunStatementFix = runStatementFix;
  runStatementFix(false);
})();

/* === خيار "حذف" على بطاقات بانتظار اعتماد أبو ليث === */
(function () {
  'use strict';

  const DISMISSED_KEY = 'laith_dismissed_approval_cards';

  function loadDismissed() {
    try {
      const arr = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveDismissed(arr) {
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(arr));
    } catch (_) {}
  }

  function getCardKey(cardEl) {
    const txt = (cardEl.textContent || '').trim().replace(/\s+/g, ' ');
    const ordMatch = txt.match(/ORD-\d+#?/i);
    if (ordMatch) return ordMatch[0].toUpperCase();
    return txt.slice(0, 60);
  }

  function attachApprovalDeleteButtons() {
    const dismissed = loadDismissed();
    const confirmBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      (b.textContent || '').trim().includes('تأكيد الاعتماد')
    );

    confirmBtns.forEach(confirmBtn => {
      const cardEl = confirmBtn.closest('div[style*="border"]') || confirmBtn.parentElement;
      if (!cardEl) return;

      const key = getCardKey(cardEl);
      if (key && dismissed.includes(key)) {
        cardEl.style.setProperty('display', 'none', 'important');
        return;
      }

      if (cardEl.querySelector('[data-laith-approval-del="1"]')) return;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.dataset.laithApprovalDel = '1';
      delBtn.textContent = '🗑️ حذف';
      delBtn.style.cssText =
        'margin-top:8px;width:100%;padding:8px 12px;border-radius:10px;border:1px solid #ef4444;background:#450a0a;color:#fecaca;font-weight:bold;cursor:pointer;font-family:inherit;';

      delBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.confirm('هل أنت متأكد من حذف هذه البطاقة من قائمة الاعتماد؟')) return;

        const currentList = loadDismissed();
        if (key && !currentList.includes(key)) {
          currentList.push(key);
          saveDismissed(currentList);
        }
        cardEl.style.setProperty('display', 'none', 'important');
      });

      confirmBtn.insertAdjacentElement('afterend', delBtn);
    });
  }

  window.__laithAttachApprovalDeleteButtons = attachApprovalDeleteButtons;
  attachApprovalDeleteButtons();
})();

/* === اختيار قسمين أو أكثر داخل "تعديل بيانات المادة مباشرة" (مانعة للتعليق ولا ترجّع القسم لورا) === */
(function () {
  'use strict';

  const ITEM_DEPTS_KEY = 'laith_item_departments_map';

  function loadDeptMap() {
    try {
      const m = JSON.parse(localStorage.getItem(ITEM_DEPTS_KEY) || '{}');
      return m && typeof m === 'object' ? m : {};
    } catch (_) {
      return {};
    }
  }

  function saveDeptMap(map) {
    try {
      localStorage.setItem(ITEM_DEPTS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function findEditItemModal() {
    const titleEl = Array.from(document.querySelectorAll('h1,h2,h3,h4,div,span,p,label')).find(el =>
      el.children.length === 0 && (el.textContent || '').includes('تعديل بيانات المادة مباشرة')
    );
    if (!titleEl) return null;

    let cur = titleEl.parentElement;
    for (let i = 0; i < 8 && cur; i++) {
      const sel = cur.querySelector('select');
      const textInp = cur.querySelector('input[type="text"]');
      if (sel && textInp) {
        return { modal: cur, sel, nameInp: textInp };
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function mountMultiDeptInEditModal() {
    const found = findEditItemModal();
    if (!found) return;
    const { modal, sel, nameInp } = found;

    const itemTitle = (nameInp.value || '').trim();
    const existing = document.getElementById('laithMultiDeptInEditModal');
    if (existing && existing.dataset.forItem === itemTitle) return;
    if (existing) existing.remove();

    const options = Array.from(sel.options)
      .map(o => (o.textContent || o.value || '').trim())
      .filter(Boolean);
    if (!options.length) return;

    const deptMap = loadDeptMap();
    const savedDepts = Array.isArray(deptMap[itemTitle]) ? deptMap[itemTitle] : [];
    const currentSelText = (sel.options[sel.selectedIndex]?.textContent || sel.value || '').trim();
    const initialChecked = savedDepts.length ? savedDepts : (currentSelText ? [currentSelText] : []);

    sel.style.width = '100%';
    sel.style.maxWidth = '100%';

    const box = document.createElement('div');
    box.id = 'laithMultiDeptInEditModal';
    box.dataset.forItem = itemTitle;
    box.style.cssText =
      'width:100%;margin-top:8px;padding:8px 10px;border-radius:10px;background:#090e1a;border:1px solid #f59e0b;color:#f8fafc;direction:rtl;box-sizing:border-box;';

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
        <span style="font-size:11px;font-weight:bold;color:#fbbf24;">أقسام المادة (قسم واحد أو أكثر):</span>
        <span id="laithEditMultiBadge" style="font-size:11px;color:#38bdf8;"></span>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">
        ${options.map((dept, idx) => {
          const isChecked = initialChecked.includes(dept) ? 'checked' : '';
          return `
            <label style="display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:8px;background:#111827;border:1px solid #334155;font-size:12px;cursor:pointer;color:#f8fafc;">
              <input type="checkbox" data-dept-opt="${idx}" value="${dept.replace(/"/g, '&quot;')}" ${isChecked} style="accent-color:#f59e0b;cursor:pointer;" />
              <span>${dept}</span>
            </label>
          `;
        }).join('')}
      </div>
    `;

    sel.insertAdjacentElement('afterend', box);

    const badge = document.getElementById('laithEditMultiBadge');
    const cbs = Array.from(box.querySelectorAll('input[type="checkbox"]'));
    let isSyncing = false;

    function updateBadgeAndStorage(chosen) {
      if (badge) {
        badge.textContent = chosen.length ? `المحدد: ${chosen.join(' + ')}` : 'حسب القائمة';
      }
      const curName = (nameInp.value || '').trim();
      if (curName) {
        const m = loadDeptMap();
        if (chosen.length > 0) m[curName] = chosen;
        else delete m[curName];
        saveDeptMap(m);
      }
    }

    function onCheckboxChange() {
      if (isSyncing) return;
      isSyncing = true;
      try {
        const chosen = cbs.filter(c => c.checked).map(c => c.value);
        updateBadgeAndStorage(chosen);
        if (chosen.length > 0) {
          const optMatch = Array.from(sel.options).find(o => (o.textContent || o.value || '').trim() === chosen[0]);
          if (optMatch) sel.value = optMatch.value;
        }
      } finally {
        isSyncing = false;
      }
    }

    cbs.forEach(cb => cb.addEventListener('change', onCheckboxChange));

    sel.onchange = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        const curText = (sel.options[sel.selectedIndex]?.textContent || sel.value || '').trim();
        if (curText) {
          const checkedNow = cbs.filter(c => c.checked);
          if (checkedNow.length <= 1) {
            cbs.forEach(c => { c.checked = (c.value === curText); });
          } else {
            const targetCb = cbs.find(c => c.value === curText);
            if (targetCb) targetCb.checked = true;
          }
          const finalChosen = cbs.filter(c => c.checked).map(c => c.value);
          updateBadgeAndStorage(finalChosen);
        }
      } finally {
        isSyncing = false;
      }
    };

    const saveBtn = Array.from(modal.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('حفظ التعديل')
    );
    if (saveBtn && !saveBtn.dataset.laithDeptSaveHooked) {
      saveBtn.dataset.laithDeptSaveHooked = '1';
      saveBtn.addEventListener('click', () => {
        const chosen = cbs.filter(c => c.checked).map(c => c.value);
        updateBadgeAndStorage(chosen);
      }, true);
    }

    updateBadgeAndStorage(cbs.filter(c => c.checked).map(c => c.value));
  }

  window.__laithMountMultiDeptInEditModal = mountMultiDeptInEditModal;
  mountMultiDeptInEditModal();
})();

/* === نافذة منبثقة مستقلة لـ "إضافة مادة للمستودع" بنفس ترتيب "تعديل بيانات المادة مباشرة" + اختيار قسم أو أكثر === */
(function () {
  'use strict';

  const ITEM_DEPTS_KEY = 'laith_item_departments_map';
  const DEPTS = ['نجارة الطقومة', 'نجارة الغرف', 'قسم التنجيد', 'إكسسوارات', 'عام'];

  function loadDeptMap() {
    try {
      const m = JSON.parse(localStorage.getItem(ITEM_DEPTS_KEY) || '{}');
      return m && typeof m === 'object' ? m : {};
    } catch (_) {
      return {};
    }
  }

  function saveDeptMap(map) {
    try {
      localStorage.setItem(ITEM_DEPTS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function findOriginalAddRowControls() {
    const saveBtn = Array.from(document.querySelectorAll('button')).find(b =>
      (b.textContent || '').trim() === 'حفظ المادة' && !b.closest('#laithAddMaterialModal')
    );
    if (!saveBtn) return null;

    const row = saveBtn.closest('form') || saveBtn.closest('tr') || saveBtn.parentElement?.parentElement;
    if (!row) return null;

    const inputs = Array.from(row.querySelectorAll('input'));
    const selects = Array.from(row.querySelectorAll('select'));

    return {
      row,
      saveBtn,
      nameInp: inputs[0] || null,
      unitInp: inputs[1] || null,
      qtyInp: inputs[2] || null,
      priceInp: inputs[3] || null,
      deptSel: selects[0] || null,
      curSel: selects[1] || null
    };
  }

  function openAddMaterialModal() {
    if (document.getElementById('laithAddMaterialModal')) return;

    const overlay = document.createElement('div');
    overlay.id = 'laithAddMaterialModal';
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:999995;background:rgba(2,6,23,0.82);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:540px;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px 18px;color:#f8fafc;box-shadow:0 20px 45px rgba(0,0,0,0.6);box-sizing:border-box;max-height:92vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;padding-bottom:8px;border-bottom:1px solid #1e293b;">
          <h3 style="margin:0;color:#fbbf24;font-size:16px;">➕ إضافة مادة جديدة للمستودع</h3>
          <button id="lamCloseBtn" type="button" style="width:32px;height:32px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#f8fafc;font-size:16px;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div style="grid-column:1/-1;">
            <label style="display:block;font-size:12px;color:#e2e8f0;margin-bottom:4px;">اسم المادة *</label>
            <input id="lamName" type="text" placeholder="مثال: إسفنج 4 سم" class="inp" style="width:100%;box-sizing:border-box;" />
          </div>

          <div>
            <label style="display:block;font-size:12px;color:#e2e8f0;margin-bottom:4px;">وحدة القياس *</label>
            <input id="lamUnit" type="text" placeholder="مثال: طقم ألواح / لوح / متر / دف" class="inp" style="width:100%;box-sizing:border-box;" />
          </div>

          <div>
            <label style="display:block;font-size:12px;color:#e2e8f0;margin-bottom:4px;">القسم الأساسي *</label>
            <select id="lamDeptSel" class="inp" style="width:100%;box-sizing:border-box;">
              ${DEPTS.map(d => `<option value="${d}">${d}</option>`).join('')}
            </select>
          </div>

          <div style="grid-column:1/-1;padding:10px;border-radius:10px;background:#090e1a;border:1px solid #f59e0b;box-sizing:border-box;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
              <span style="font-size:12px;font-weight:bold;color:#fbbf24;">أقسام المادة (اختر قسم أو أكثر):</span>
              <span id="lamDeptsPreview" style="font-size:11px;color:#38bdf8;"></span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${DEPTS.map((d, i) => `
                <label style="display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:8px;background:#111827;border:1px solid #334155;font-size:12px;cursor:pointer;color:#f8fafc;">
                  <input type="checkbox" data-lam-dept="${i}" value="${d}" ${i === 0 ? 'checked' : ''} style="accent-color:#f59e0b;cursor:pointer;" />
                  <span>${d}</span>
                </label>
              `).join('')}
            </div>
          </div>

          <div>
            <label style="display:block;font-size:12px;color:#e2e8f0;margin-bottom:4px;">الرصيد بالمستودع</label>
            <input id="lamQty" type="number" step="any" value="0" class="inp ltr" style="width:100%;box-sizing:border-box;" />
          </div>

          <div>
            <label style="display:block;font-size:12px;color:#e2e8f0;margin-bottom:4px;">سعر الوحدة والعملة</label>
            <div style="display:flex;gap:6px;">
              <input id="lamPrice" type="number" step="any" value="0" class="inp ltr" style="flex:1;min-width:0;box-sizing:border-box;" />
              <select id="lamCur" class="inp" style="width:74px;box-sizing:border-box;">
                <option value="USD">$</option>
                <option value="SYP">ل.س</option>
              </select>
            </div>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:16px;padding-top:10px;border-top:1px solid #1e293b;">
          <button id="lamCancelBtn" type="button" style="padding:9px 16px;border-radius:10px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-weight:bold;cursor:pointer;">إلغاء</button>
          <button id="lamSaveBtn" type="button" style="padding:9px 22px;border-radius:10px;border:none;background:#fbbf24;color:#020617;font-weight:bold;font-size:14px;cursor:pointer;">💾 حفظ المادة</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const closeModal = () => overlay.remove();
    document.getElementById('lamCloseBtn').onclick = closeModal;
    document.getElementById('lamCancelBtn').onclick = closeModal;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    const deptSel = document.getElementById('lamDeptSel');
    const preview = document.getElementById('lamDeptsPreview');
    const cbs = Array.from(overlay.querySelectorAll('input[type="checkbox"]'));

    function syncPreview() {
      const chosen = cbs.filter(c => c.checked).map(c => c.value);
      preview.textContent = chosen.length ? `المحدد: ${chosen.join(' + ')}` : 'لم يتم تحديد قسم';
      if (chosen.length > 0 && deptSel.value !== chosen[0]) {
        deptSel.value = chosen[0];
      }
    }

    cbs.forEach(c => c.addEventListener('change', syncPreview));
    deptSel.addEventListener('change', () => {
      const val = deptSel.value;
      const checkedNow = cbs.filter(c => c.checked);
      if (checkedNow.length <= 1) {
        cbs.forEach(c => { c.checked = (c.value === val); });
      } else {
        const targetCb = cbs.find(c => c.value === val);
        if (targetCb) targetCb.checked = true;
      }
      syncPreview();
    });
    syncPreview();

    document.getElementById('lamSaveBtn').onclick = () => {
      const nameVal = document.getElementById('lamName').value.trim();
      const unitVal = document.getElementById('lamUnit').value.trim();
      const qtyVal = document.getElementById('lamQty').value;
      const priceVal = document.getElementById('lamPrice').value;
      const curVal = document.getElementById('lamCur').value;
      const chosenDepts = cbs.filter(c => c.checked).map(c => c.value);

      if (!nameVal) {
        alert('الرجاء إدخال اسم المادة');
        return;
      }

      const map = loadDeptMap();
      if (chosenDepts.length > 0) {
        map[nameVal] = chosenDepts;
        saveDeptMap(map);
      }

      const orig = findOriginalAddRowControls();
      if (orig) {
        if (orig.nameInp) {
          orig.nameInp.value = nameVal;
          orig.nameInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (orig.unitInp) {
          orig.unitInp.value = unitVal || 'قطعة';
          orig.unitInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (orig.qtyInp) {
          orig.qtyInp.value = qtyVal;
          orig.qtyInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (orig.priceInp) {
          orig.priceInp.value = priceVal;
          orig.priceInp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (orig.deptSel && chosenDepts[0]) {
          const opt = Array.from(orig.deptSel.options).find(o => (o.textContent || o.value).trim() === chosenDepts[0]);
          if (opt) {
            orig.deptSel.value = opt.value;
            orig.deptSel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        if (orig.curSel) {
          const optC = Array.from(orig.curSel.options).find(o => o.value === curVal || (o.textContent || '').includes(curVal === 'USD' ? '$' : 'ل.س'));
          if (optC) {
            orig.curSel.value = optC.value;
            orig.curSel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        orig.saveBtn.click();
      }

      closeModal();
    };
  }

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    const txt = (btn.textContent || '').trim();
    if (txt.includes('إضافة مادة للمستودع') || txt.includes('إضافة مادة جديدة')) {
      e.preventDefault();
      e.stopPropagation();
      openAddMaterialModal();
    }
  }, true);
})();

/* === شريط بحث + أزرار تصفية حسب القسم + إجمالي كل مادة (شامل وحدة "دف") + كشف كامل ومفصّل + زر "رصيد الكل" (حصري للإدارة) === */
(function () {
  'use strict';

  const ITEM_DEPTS_KEY = 'laith_item_departments_map';
  const FILTER_DEPTS = ['الكل', 'نجارة الطقومة', 'نجارة الغرف', 'قسم التنجيد', 'إكسسوارات', 'عام'];
  let activeDeptFilter = 'الكل';

  function isAdmin() {
    if (typeof window.laithIsCurrentUserAdmin === 'function') {
      return window.laithIsCurrentUserAdmin();
    }
    const u = (localStorage.getItem('laith_saved_login_user') || '').trim();
    return u === 'أبو ليث' || u === 'أبو قصي';
  }

  function loadDeptMap() {
    try {
      const m = JSON.parse(localStorage.getItem(ITEM_DEPTS_KEY) || '{}');
      return m && typeof m === 'object' ? m : {};
    } catch (_) {
      return {};
    }
  }

  function toEnNum(str) {
    const cleaned = String(str || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/,/g, '');
    const m = cleaned.match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }

  function formatMoney(num, cur) {
    const rounded = Math.round((Number(num) || 0) * 100) / 100;
    return cur === 'SYP' ? `${rounded.toLocaleString('en-US')} ل.س` : `$${rounded.toLocaleString('en-US')}`;
  }

  function findMaterialCards() {
    const editBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      (b.textContent || '').trim().includes('تعديل')
    );

    const cards = [];
    const seen = new Set();

    editBtns.forEach(btn => {
      let cur = btn.parentElement;
      for (let i = 0; i < 5 && cur; i++) {
        const txt = (cur.textContent || '').trim();
        const hasPlusMinus = txt.includes('+1') || txt.includes('-1') || txt.includes('1+') || txt.includes('1-');
        const hasPrice = txt.includes('$') || txt.includes('ل.س');
        if (hasPlusMinus && hasPrice && txt.length < 320 && !seen.has(cur)) {
          seen.add(cur);
          cards.push(cur);
          break;
        }
        cur = cur.parentElement;
      }
    });

    return cards;
  }

  function parseCardData(card, deptMap) {
    const text = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();

    const isSyp = text.includes('ل.س');
    const currency = isSyp ? 'SYP' : 'USD';
    let price = 0;
    const priceMatch = text.match(/(\$|ل\.س)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(\$|ل\.س)/);
    if (priceMatch) {
      price = toEnNum(priceMatch[2] || priceMatch[3]);
    }

    let qty = 0;
    let unit = 'قطعة';
    const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/);
    if (qtyMatch) {
      qty = toEnNum(qtyMatch[1]);
      unit = qtyMatch[2];
    }

    const lines = (card.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
    const name = lines.find(l =>
      !l.includes('تعديل') &&
      !l.includes('$') &&
      !l.includes('ل.س') &&
      !l.includes('منخفض') &&
      !l.includes('الإجمالي:') &&
      !/^[-+1\s]+$/.test(l) &&
      !/^\d+(\.\d+)?\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/.test(l)
    ) || 'مادة';

    const savedDepts = Array.isArray(deptMap[name]) ? deptMap[name] : [];
    const textMatchedDepts = FILTER_DEPTS.slice(1).filter(d => text.includes(d));
    const depts = savedDepts.length ? savedDepts : (textMatchedDepts.length ? textMatchedDepts : ['عام']);
    const isLow = text.includes('منخفض') || qty <= 2;

    return { card, name, qty, unit, price, currency, total: qty * price, depts, isLow };
  }

  function openTotalBalanceModal(allItems) {
    const old = document.getElementById('laithTotalOnlyModal');
    if (old) old.remove();

    let totalUsd = 0;
    let totalSyp = 0;
    allItems.forEach(i => {
      if (i.currency === 'SYP') totalSyp += i.total;
      else totalUsd += i.total;
    });

    const overlay = document.createElement('div');
    overlay.id = 'laithTotalOnlyModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999997;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:420px;background:#0b1220;border:1.5px solid #10b981;border-radius:16px;padding:18px;color:#f8fafc;box-sizing:border-box;text-align:center;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#34d399;font-size:16px;">💰 رصيد المستودع الكامل (الكل)</h3>
          <button id="ltmClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="padding:14px;border-radius:12px;background:#020617;border:1px solid #10b981;margin-bottom:10px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">الإجمالي بالدولار ($)</div>
          <div style="font-size:24px;font-weight:bold;color:#34d399;">${formatMoney(totalUsd, 'USD')}</div>
        </div>

        ${totalSyp > 0 ? `
        <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #38bdf8;margin-bottom:10px;">
          <div style="font-size:12px;color:#94a3b8;margin-bottom:4px;">الإجمالي بالليرة السورية (ل.س)</div>
          <div style="font-size:20px;font-weight:bold;color:#38bdf8;">${formatMoney(totalSyp, 'SYP')}</div>
        </div>` : ''}

        <div style="font-size:13px;color:#fbbf24;font-weight:bold;margin-top:8px;">عدد الأصناف الكلي: ${allItems.length} صنف</div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('ltmClose').onclick = () => overlay.remove();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  }

  function openFullFinancialReport(items, filterLabel) {
    const old = document.getElementById('laithInvReportModal');
    if (old) old.remove();

    let totalUsd = 0;
    let totalSyp = 0;
    items.forEach(i => {
      if (i.currency === 'SYP') totalSyp += i.total;
      else totalUsd += i.total;
    });
    const zeroPriceCount = items.filter(i => i.price <= 0).length;

    const rows = items.map(i => `
      <tr style="border-bottom:1px solid #1e293b;">
        <td style="padding:7px 6px;font-size:12px;color:#f8fafc;">
          ${i.name}${i.price <= 0 ? ' <span style="color:#f87171;font-size:10px;">(بدون سعر)</span>' : ''}
          <div style="font-size:10px;color:#94a3b8;">${i.depts.join(' + ')}</div>
        </td>
        <td style="padding:7px 6px;font-size:12px;color:#cbd5e1;white-space:nowrap;">${i.qty} ${i.unit}</td>
        <td style="padding:7px 6px;font-size:12px;color:#fbbf24;white-space:nowrap;">${formatMoney(i.price, i.currency)}</td>
        <td style="padding:7px 6px;font-size:12px;font-weight:bold;color:#34d399;white-space:nowrap;">${formatMoney(i.total, i.currency)}</td>
      </tr>
    `).join('') || `<tr><td colspan="4" style="padding:12px;text-align:center;color:#94a3b8;">لا توجد مواد مطابقة للتصفية الحالية</td></tr>`;

    const waLines = [
      `📦 *كشف جرد ورصيد المستودع الكامل (${filterLabel})*`,
      'معمل الليث لتصنيع المفروشات',
      `عدد الأصناف: ${items.length}`,
      '────────────────────',
      ...items.map(i => `• ${i.name} [${i.depts.join(' + ')}]: ${i.qty} ${i.unit} × ${formatMoney(i.price, i.currency)} = *${formatMoney(i.total, i.currency)}*`),
      '────────────────────',
      `💰 *الإجمالي بالدولار:* *${formatMoney(totalUsd, 'USD')}*`,
      ...(totalSyp > 0 ? [`💵 *الإجمالي بالليرة:* *${formatMoney(totalSyp, 'SYP')}*`] : [])
    ].join('\n');

    const overlay = document.createElement('div');
    overlay.id = 'laithInvReportModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999996;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:650px;max-height:88vh;overflow-y:auto;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:15px;">📋 كشف كامل (مالي + أعداد) — ${filterLabel}</h3>
          <button id="lirClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <div style="flex:1;min-width:130px;padding:10px;border-radius:10px;background:#020617;border:1px solid #10b981;">
            <div style="font-size:11px;color:#94a3b8;">الإجمالي ($)</div>
            <div style="font-size:15px;font-weight:bold;color:#34d399;">${formatMoney(totalUsd, 'USD')}</div>
          </div>
          ${totalSyp > 0 ? `
          <div style="flex:1;min-width:130px;padding:10px;border-radius:10px;background:#020617;border:1px solid #38bdf8;">
            <div style="font-size:11px;color:#94a3b8;">الإجمالي (ل.س)</div>
            <div style="font-size:15px;font-weight:bold;color:#38bdf8;">${formatMoney(totalSyp, 'SYP')}</div>
          </div>` : ''}
          <div style="flex:1;min-width:110px;padding:10px;border-radius:10px;background:#020617;border:1px solid #334155;">
            <div style="font-size:11px;color:#94a3b8;">عدد الأصناف</div>
            <div style="font-size:15px;font-weight:bold;color:#fbbf24;">${items.length}${zeroPriceCount ? ` <span style="font-size:10px;color:#f87171;">(${zeroPriceCount} بدون سعر)</span>` : ''}</div>
          </div>
        </div>

        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;text-align:right;">
            <thead>
              <tr style="background:#020617;color:#fbbf24;font-size:12px;border-bottom:1px solid #334155;">
                <th style="padding:7px 6px;">المادة والقسم</th>
                <th style="padding:7px 6px;">الكمية</th>
                <th style="padding:7px 6px;">السعر</th>
                <th style="padding:7px 6px;">الإجمالي</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap;">
          <button id="lirCopy" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#f8fafc;font-weight:bold;cursor:pointer;">📋 نسخ الكشف</button>
          <button id="lirWa" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 إرسال واتساب</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('lirClose').onclick = () => overlay.remove();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.getElementById('lirCopy').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(waLines).catch(() => {});
    };
    document.getElementById('lirWa').onclick = () => {
      window.open(`https://wa.me/?text=${encodeURIComponent(waLines)}`, '_blank');
    };
  }

  function openDetailedCountsReport(items, filterLabel) {
    const old = document.getElementById('laithInvReportModal');
    if (old) old.remove();

    const byUnit = {};
    items.forEach(i => {
      byUnit[i.unit] = (byUnit[i.unit] || 0) + (Number(i.qty) || 0);
    });

    const unitBadgesHtml = Object.entries(byUnit).map(([u, total]) => `
      <div style="padding:8px 12px;border-radius:10px;background:#020617;border:1px solid #38bdf8;font-size:12px;">
        <span style="color:#94a3b8;">إجمالي (${u}): </span>
        <strong style="color:#38bdf8;font-size:14px;">${total.toLocaleString('en-US')}</strong>
      </div>
    `).join('');

    const rows = items.map(i => `
      <tr style="border-bottom:1px solid #1e293b;">
        <td style="padding:7px 6px;font-size:12px;color:#f8fafc;">${i.name}</td>
        <td style="padding:7px 6px;font-size:11px;color:#cbd5e1;">${i.depts.join(' + ')}</td>
        <td style="padding:7px 6px;font-size:13px;font-weight:bold;color:#fbbf24;white-space:nowrap;">${i.qty}</td>
        <td style="padding:7px 6px;font-size:12px;color:#94a3b8;white-space:nowrap;">${i.unit}</td>
        <td style="padding:7px 6px;font-size:11px;font-weight:bold;color:${i.isLow ? '#f87171' : '#34d399'};white-space:nowrap;">${i.isLow ? '⚠️ منخفض' : '✓ متوفر'}</td>
      </tr>
    `).join('') || `<tr><td colspan="5" style="padding:12px;text-align:center;color:#94a3b8;">لا توجد مواد مطابقة</td></tr>`;

    const waLines = [
      `🔢 *كشف مفصّل للأعداد والجرد (${filterLabel})*`,
      'معمل الليث لتصنيع المفروشات',
      `عدد الأصناف: ${items.length}`,
      '────────────────────',
      ...Object.entries(byUnit).map(([u, total]) => `• إجمالي (${u}): *${total.toLocaleString('en-US')}*`),
      '────────────────────',
      ...items.map(i => `• ${i.name} [${i.depts.join(' + ')}]: *${i.qty} ${i.unit}* (${i.isLow ? 'منخفض' : 'متوفر'})`)
    ].join('\n');

    const overlay = document.createElement('div');
    overlay.id = 'laithInvReportModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999996;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:650px;max-height:88vh;overflow-y:auto;background:#0b1220;border:1.5px solid #38bdf8;border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#38bdf8;font-size:15px;">🔢 كشف مفصّل للأعداد (جرد كميات) — ${filterLabel}</h3>
          <button id="lirClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          ${unitBadgesHtml}
        </div>

        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;text-align:right;">
            <thead>
              <tr style="background:#020617;color:#38bdf8;font-size:12px;border-bottom:1px solid #334155;">
                <th style="padding:7px 6px;">المادة</th>
                <th style="padding:7px 6px;">القسم</th>
                <th style="padding:7px 6px;">العدد</th>
                <th style="padding:7px 6px;">الوحدة</th>
                <th style="padding:7px 6px;">الحالة</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;flex-wrap:wrap;">
          <button id="lirCopy" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#f8fafc;font-weight:bold;cursor:pointer;">📋 نسخ الجرد</button>
          <button id="lirWa" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 إرسال واتساب</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('lirClose').onclick = () => overlay.remove();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.getElementById('lirCopy').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(waLines).catch(() => {});
    };
    document.getElementById('lirWa').onclick = () => {
      window.open(`https://wa.me/?text=${encodeURIComponent(waLines)}`, '_blank');
    };
  }

  function updateInventoryAdminTools() {
    const existingToolbar = document.getElementById('laithInventoryToolbar');
    if (!isAdmin()) {
      if (existingToolbar) existingToolbar.remove();
      document.querySelectorAll('.laith-item-total-badge').forEach(el => el.remove());
      return;
    }

    const cards = findMaterialCards();
    if (!cards.length) return;

    const firstCard = cards[0];
    const gridParent = firstCard.parentElement;
    if (!gridParent) return;

    const deptMap = loadDeptMap();
    const allParsed = cards.map(c => parseCardData(c, deptMap));

    allParsed.forEach(item => {
      let badge = item.card.querySelector('.laith-item-total-badge');
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'laith-item-total-badge';
        badge.style.cssText = 'margin-top:6px;padding:4px 8px;border-radius:8px;background:#020617;border:1px solid #10b981;color:#34d399;font-size:11px;font-weight:bold;text-align:center;';
        item.card.appendChild(badge);
      }
      badge.textContent = item.price > 0
        ? `الإجمالي: ${formatMoney(item.total, item.currency)}`
        : 'الإجمالي: بدون سعر ⚠️';
      badge.style.borderColor = item.price > 0 ? '#10b981' : '#ef4444';
      badge.style.color = item.price > 0 ? '#34d399' : '#fca5a5';
    });

    let toolbar = existingToolbar;
    if (!toolbar) {
      toolbar = document.createElement('div');
      toolbar.id = 'laithInventoryToolbar';
      toolbar.style.cssText = 'width:100%;margin:10px 0 12px;padding:12px;border-radius:12px;background:#0b1220;border:1.5px solid #f59e0b;display:flex;flex-direction:column;gap:10px;direction:rtl;box-sizing:border-box;';

      const deptBtnsHtml = FILTER_DEPTS.map(d => `
        <button type="button" data-laith-dept-filter="${d}" style="padding:5px 10px;border-radius:8px;border:1px solid #334155;background:#111827;color:#e2e8f0;font-size:12px;font-weight:bold;cursor:pointer;white-space:nowrap;">${d}</button>
      `).join('');

      toolbar.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;flex:1;min-width:190px;">
            <input id="laithInvSearchInput" type="text" placeholder="🔍 ابحث عن مادة (اسفنج، سكك، مفصلات)..." style="flex:1;padding:7px 10px;border-radius:8px;border:1px solid #334155;background:#020617;color:#f8fafc;font-family:inherit;font-size:13px;" />
            <button id="laithInvClearSearch" type="button" style="padding:7px 10px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#f8fafc;cursor:pointer;">✕</button>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${deptBtnsHtml}
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:flex-start;gap:8px;flex-wrap:wrap;border-top:1px solid #1e293b;padding-top:8px;">
          <button id="laithInvFullReportBtn" type="button" style="padding:7px 12px;border-radius:8px;border:none;background:#f59e0b;color:#020617;font-weight:bold;font-size:12px;cursor:pointer;">📋 كشف كامل (مالي + أعداد)</button>
          <button id="laithInvCountsReportBtn" type="button" style="padding:7px 12px;border-radius:8px;border:1px solid #38bdf8;background:#0f172a;color:#38bdf8;font-weight:bold;font-size:12px;cursor:pointer;">🔢 كشف مفصّل للأعداد</button>
          <button id="laithInvTotalOnlyBtn" type="button" style="padding:7px 12px;border-radius:8px;border:1px solid #10b981;background:#052e16;color:#34d399;font-weight:bold;font-size:12px;cursor:pointer;">💰 رصيد الكل</button>
        </div>
      `;

      gridParent.parentElement.insertBefore(toolbar, gridParent);

      const searchInp = document.getElementById('laithInvSearchInput');
      document.getElementById('laithInvClearSearch').onclick = () => {
        searchInp.value = '';
        updateInventoryAdminTools();
      };
      searchInp.addEventListener('input', () => updateInventoryAdminTools());

      toolbar.querySelectorAll('[data-laith-dept-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeDeptFilter = btn.dataset.laithDeptFilter || 'الكل';
          updateInventoryAdminTools();
        });
      });
    }

    toolbar.querySelectorAll('[data-laith-dept-filter]').forEach(btn => {
      const isAct = btn.dataset.laithDeptFilter === activeDeptFilter;
      btn.style.background = isAct ? '#f59e0b' : '#111827';
      btn.style.color = isAct ? '#020617' : '#e2e8f0';
      btn.style.borderColor = isAct ? '#f59e0b' : '#334155';
    });

    const q = (document.getElementById('laithInvSearchInput')?.value || '').trim().toLowerCase();
    const visibleItems = [];

    allParsed.forEach(item => {
      const matchSearch = !q || item.name.toLowerCase().includes(q) || (item.card.textContent || '').toLowerCase().includes(q);
      const matchDept = activeDeptFilter === 'الكل' || item.depts.includes(activeDeptFilter);
      const show = matchSearch && matchDept;
      item.card.style.display = show ? '' : 'none';
      if (show) {
        visibleItems.push(item);
      }
    });

    const fullBtn = document.getElementById('laithInvFullReportBtn');
    const countsBtn = document.getElementById('laithInvCountsReportBtn');
    const totalOnlyBtn = document.getElementById('laithInvTotalOnlyBtn');
    if (fullBtn) fullBtn.onclick = () => openFullFinancialReport(visibleItems, activeDeptFilter);
    if (countsBtn) countsBtn.onclick = () => openDetailedCountsReport(visibleItems, activeDeptFilter);
    if (totalOnlyBtn) totalOnlyBtn.onclick = () => openTotalBalanceModal(allParsed);
  }

  window.__laithUpdateInventoryAdminTools = updateInventoryAdminTools;
  updateInventoryAdminTools();
})();

/* === منسّق خفيف مع قفل Debounce يمنع التراكم عند التعديلات المتتالية === */
(function () {
  'use strict';
  let syncTimer = null;
  let isRunning = false;

  function runSafeLightSync() {
    if (isRunning) return;
    isRunning = true;
    try {
      if (typeof window.__laithBindCanvasAndEraser === 'function') window.__laithBindCanvasAndEraser();
      if (typeof window.__laithMountWorkerCalc === 'function') window.__laithMountWorkerCalc();
      if (typeof window.__laithSyncAccessAndAdminBox === 'function') window.__laithSyncAccessAndAdminBox();
      if (typeof window.__laithHideWaBadge === 'function') window.__laithHideWaBadge();
      if (typeof window.__laithMountBackBtn === 'function') window.__laithMountBackBtn();
      if (typeof window.__laithRefreshStatementAndHooks === 'function') window.__laithRefreshStatementAndHooks();
      if (typeof window.__laithSetupAutoFillLogin === 'function') window.__laithSetupAutoFillLogin();
      if (typeof window.__laithAttachApprovalDeleteButtons === 'function') window.__laithAttachApprovalDeleteButtons();
      if (typeof window.__laithMountMultiDeptInEditModal === 'function') window.__laithMountMultiDeptInEditModal();
      if (typeof window.__laithUpdateInventoryAdminTools === 'function') window.__laithUpdateInventoryAdminTools();
    } catch (_) {}
    setTimeout(() => {
      isRunning = false;
    }, 120);
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(runSafeLightSync, 250);
  }

  document.addEventListener('click', (e) => {
    const el = e.target;
    if (
      !el ||
      el.closest('#laithMultiDeptInEditModal') ||
      el.closest('#laithAddMaterialModal') ||
      el.closest('#laithDirectRowEditor') ||
      el.closest('#laithDirectAccountEditor') ||
      el.closest('#laithInventoryToolbar') ||
      el.closest('#laithInvReportModal') ||
      el.closest('#laithTotalOnlyModal')
    ) return;
    const txt = (el.textContent || '').trim();
    if (
      txt.includes('كشف حساب') ||
      txt.includes('العمال') ||
      txt.includes('الطلبيات') ||
      txt.includes('المستودع') ||
      txt.includes('تعديل') ||
      txt.includes('اعتماد') ||
      txt.includes('دخول') ||
      txt.includes('+1') ||
      txt.includes('-1') ||
      txt.includes('1+') ||
      txt.includes('1-') ||
      txt.includes('حفظ') ||
      el.id === 'laithDirectEditAccBtn'
    ) {
      scheduleSync();
    }
  }, true);

  setTimeout(runSafeLightSync, 400);
})();
