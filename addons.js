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
