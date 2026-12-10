(function () {
  'use strict';

  function enhanceNumPadAndLine() {
    const pad = document.getElementById('laithMiniNumPad');
    if (pad && !pad.dataset.laithAddonReady) {
      pad.dataset.laithAddonReady = '1';
      const statusEl = document.getElementById('laithNumPadStatus');
      let currentVal = '';

      pad.querySelectorAll('button').forEach(btn => {
        const txt = btn.textContent.trim();
        if (/^[0-9.]$/.test(txt)) {
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (txt === '.' && currentVal.includes('.')) return;
            currentVal += txt;
            if (statusEl) {
              statusEl.textContent = `📍 القيمة: [ ${currentVal} ] — المس مكانها بالرسمة`;
            }
          }, true);
        } else if (txt.includes('تصفير') || txt.includes('مسح')) {
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            currentVal = currentVal.slice(0, -1);
            if (statusEl) {
              statusEl.textContent = currentVal
                ? `📍 القيمة: [ ${currentVal} ] — المس مكانها بالرسمة`
                : '🔢 اختر أرقام أو فاصلة (.) ثم المس مكانه بالرسمة:';
            }
          }, true);
        }
      });
    }
  }

  if (document.readyState !== 'loading') enhanceNumPadAndLine();
  else document.addEventListener('DOMContentLoaded', enhanceNumPadAndLine);
})();
