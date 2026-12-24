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
/* === إضافة حساب ساعات الحضور والانصراف تلقائياً للعمال (addons.js) === */
(function () {
  'use strict';

  function initTimeCalculatorAddon() {
    const form = document.getElementById('payrollActionForm');
    const typeSel = document.getElementById('paTypeSelect');
    const valInput = document.getElementById('paValueInput');
    const noteInput = document.getElementById('paNoteInput');
    if (!form || !typeSel || !valInput || document.getElementById('laithTimeInOutBox')) return;

    // إنشاء صندوق اختيار ساعة الدخول وساعة الخروج
    const box = document.createElement('div');
    box.id = 'laithTimeInOutBox';
    box.className = 'hidden';
    box.style.cssText = 'grid-column:1 / -1;display:flex;flex-wrap:wrap;gap:10px;align-items:end;padding:10px 12px;border-radius:12px;background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.35);margin-top:6px;';
    box.innerHTML = `
      <div style="flex:1;min-width:130px;">
        <label class="lbl" style="color:#7dd3fc;">🕘 ساعة الحضور (إجا)</label>
        <input id="laithTimeIn" type="time" value="09:00" class="inp ltr" />
      </div>
      <div style="flex:1;min-width:130px;">
        <label class="lbl" style="color:#7dd3fc;">🕔 ساعة الانصراف (راح)</label>
        <input id="laithTimeOut" type="time" value="17:00" class="inp ltr" />
      </div>
      <div style="flex:1.4;min-width:170px;">
        <div id="laithTimeCalcPreview" class="xs bold" style="color:#34d399;padding:9px 10px;border-radius:10px;background:#080b11;border:1px solid #1e293b;text-align:center;">
          المدة: 8 ساعات
        </div>
      </div>
    `;

    form.appendChild(box);

    const timeInEl = document.getElementById('laithTimeIn');
    const timeOutEl = document.getElementById('laithTimeOut');
    const previewEl = document.getElementById('laithTimeCalcPreview');

    function calcHours() {
      const tIn = timeInEl.value;
      const tOut = timeOutEl.value;
      if (!tIn || !tOut) return;

      const [h1, m1] = tIn.split(':').map(Number);
      const [h2, m2] = tOut.split(':').map(Number);

      let diffMin = (h2 * 60 + m2) - (h1 * 60 + m1);
      // في حال الدوام عبر منتصف الليل
      if (diffMin < 0) diffMin += 24 * 60;

      const hours = Number((diffMin / 60).toFixed(2));
      valInput.value = hours;
      valInput.dispatchEvent(new Event('input', { bubbles: true }));

      previewEl.textContent = `⏱️ صافي الدوام: ${hours} ساعة (من ${tIn} إلى ${tOut})`;
      if (noteInput && (!noteInput.value || noteInput.value.startsWith('دوام من '))) {
        noteInput.value = `دوام من ${tIn} إلى ${tOut}`;
      }
    }

    function toggleBoxVisibility() {
      const show = typeSel.value === 'hours';
      box.classList.toggle('hidden', !show);
      if (show) calcHours();
    }

    typeSel.addEventListener('change', toggleBoxVisibility);
    timeInEl.addEventListener('change', calcHours);
    timeInEl.addEventListener('input', calcHours);
    timeOutEl.addEventListener('change', calcHours);
    timeOutEl.addEventListener('input', calcHours);

    toggleBoxVisibility();
  }

  // التأكد من تركيب الإضافة حتى بعد التنقل بين الأقسام
  setInterval(initTimeCalculatorAddon, 800);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTimeCalculatorAddon);
  } else {
    initTimeCalculatorAddon();
  }
})();
