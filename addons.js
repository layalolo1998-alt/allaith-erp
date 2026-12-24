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

    document.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt === 'مسح' && !btn.dataset.laithClearStepHooked) {
        btn.dataset.laithClearStepHooked = '1';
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
          btn.addEventListener(ev, handler, true);
        });
      }
    });
  }

  bindCanvasAndEraser();
  setInterval(bindCanvasAndEraser, 1000);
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
      window.location.reload(true);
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

  setTimeout(checkForAppUpdate, 2000);
  setInterval(checkForAppUpdate, 60000);
})();

(function () {
  'use strict';
  const manifestLink = document.getElementById('pwaManifestLink');
  if (manifestLink) manifestLink.setAttribute('href', './manifest.json');
  const appleIcon = document.getElementById('pwaAppleIcon');
  if (appleIcon) appleIcon.setAttribute('href', './IMG-20261209-WA0001.jpg');
})();

/* === حاسبة دوام العمال بالساعات والليرة السورية (مستقلة داخل addons.js) === */
(function () {
  'use strict';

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
        <div style="font-weight:bold;color:#fbbf24;font-size:15px;">⏱️ حاسبة الدوام السريعة (بالساعات والليرة السورية)</div>
        <div style="font-size:12px;color:#94a3b8;">مستقلة عن الدولار وسعر الصرف</div>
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
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">🕘 ساعة الحضور (إجا)</label>
          <input id="lwcIn" type="time" value="09:00" class="inp ltr" style="width:100%;" />
        </div>
        <div>
          <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">🕕 ساعة الانصراف (راح)</label>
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
      const [h1, m1] = (elIn.value || '09:00').split(':').map(Number);
      const [h2, m2] = (elOut.value || '18:00').split(':').map(Number);
      let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
      if (mins < 0) mins += 1440;
      const hours = Number((mins / 60).toFixed(2));
      const dayPay = weekly / days;
      const hourPay = dayPay / 9;
      const total = Math.round(hours * hourPay);

      elRes.textContent = `المدة: ${hours} ساعة | المستحق اليوم: ${total.toLocaleString('en-US')} ل.س`;
      return { hours, total, tIn: elIn.value, tOut: elOut.value };
    }

    [elWeekly, elDays, elIn, elOut].forEach(el => {
      el.addEventListener('input', calc);
      el.addEventListener('change', calc);
    });

    elBtn.addEventListener('click', () => {
      const data = calc();
      const valInput = document.getElementById('paValueInput');
      const noteInput = document.getElementById('paNoteInput');
      const typeSel = document.getElementById('paTypeSelect');
      if (typeSel) {
        typeSel.value = 'hours';
        typeSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (valInput) {
        valInput.value = data.hours;
        valInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (noteInput) {
        noteInput.value = `دوام من ${data.tIn} إلى ${data.tOut} (${data.total.toLocaleString('en-US')} ل.س)`;
      }
    });

    calc();
  }

  setInterval(mountLaithWorkerCalc, 800);
  mountLaithWorkerCalc();
})();

/* === خيار "تحكم كامل (أدمن)" داخل فورم إضافة / تعديل عامل أو نجار + إدارة صلاحيات الأدمن === */
(function () {
  'use strict';

  const BASE_ADMINS = ['أبو ليث', 'أبو قصي'];
  const CUSTOM_ADMINS_KEY = 'laith_custom_full_admins';
  const CUSTOM_CREDS_KEY = 'laith_custom_admin_creds';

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

  function getAllAdmins() {
    return Array.from(new Set([...BASE_ADMINS, ...getCustomAdmins()]));
  }

  function getActiveIdentityText() {
    const bodyText = document.body ? document.body.innerText : '';
    const savedUser = (localStorage.getItem('laith_saved_login_user') || '').trim();
    const badgeText = Array.from(
      document.querySelectorAll('#currentUserBadge, .user-badge, [data-user-name], header, nav')
    )
      .map(el => el.textContent || '')
      .join(' ');
    return `${bodyText} ${savedUser} ${badgeText}`;
  }

  function isAdminUser() {
    const admins = getAllAdmins();
    const identity = getActiveIdentityText();
    return admins.some(name => name && identity.includes(name));
  }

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

    if (isAdminUser()) {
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
    return { nameInp, phoneInp, passInp };
  }

  function mountFullAdminCheckbox() {
    if (document.getElementById('laithFullAdminToggleWrap')) return;

    const permsHeading = Array.from(document.querySelectorAll('h2,h3,h4,div,label,p')).find(el =>
      el.children.length === 0 && (el.textContent || '').includes('الأقسام والصلاحيات المسموحة له')
    );
    if (!permsHeading) return;

    const container = permsHeading.parentElement;
    if (!container) return;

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

    const saveBtn = Array.from(document.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('حفظ بيانات العامل')
    );
    if (saveBtn && !saveBtn.dataset.laithAdminHook) {
      saveBtn.dataset.laithAdminHook = '1';
      saveBtn.addEventListener('click', () => {
        const box = document.getElementById('laithFullAdminCheckbox');
        if (!box || !box.checked) return;
        const { nameInp, phoneInp, passInp } = findWorkerFormInputs();
        addCustomAdmin(
          nameInp ? nameInp.value : '',
          phoneInp ? phoneInp.value : '',
          passInp ? passInp.value : ''
        );
      });
    }
  }

  setInterval(() => {
    applyAccessRules();
    mountFullAdminCheckbox();
  }, 600);
  applyAccessRules();
  mountFullAdminCheckbox();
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

  setInterval(setupAutoFillLogin, 600);
  setupAutoFillLogin();
})();
