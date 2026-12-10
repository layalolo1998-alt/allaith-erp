(function () {
  'use strict';

  function getTargetInput() {
    const pad = document.getElementById('laithMiniNumPad');
    if (!pad) return null;
    const candidates = Array.from(document.querySelectorAll('input, textarea'))
      .filter(el => {
        if (el.type === 'hidden' || el.disabled || el.readOnly) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !pad.contains(el);
      });
    return candidates[candidates.length - 1] || null;
  }

  function trimLastChar(str) {
    return (str || '').slice(0, -1);
  }

  function applyBackspace(e) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }

    const statusEl = document.getElementById('laithNumPadStatus');
    const inp = getTargetInput();

    if (inp && typeof inp.value === 'string' && inp.value.length > 0) {
      inp.value = trimLastChar(inp.value);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      if (statusEl) {
        statusEl.textContent = inp.value
          ? `📍 القيمة: [ ${inp.value} ] — المس مكانها بالرسمة`
          : '🔢 اختر أرقام أو فاصلة (.) ثم المس مكانه بالرسمة:';
      }
      return;
    }

    if (statusEl) {
      const m = statusEl.textContent.match(/\[\s*([^\]]*)\s*\]/);
      if (m && m[1].length > 0) {
        const nextVal = trimLastChar(m[1]);
        statusEl.textContent = nextVal
          ? `📍 القيمة: [ ${nextVal} ] — المس مكانها بالرسمة`
          : '🔢 اختر أرقام أو فاصلة (.) ثم المس مكانه بالرسمة:';
      }
    }
  }

  function hookClearButtons() {
    const pad = document.getElementById('laithMiniNumPad');
    if (!pad) return;

    pad.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt.includes('مسح') || txt.includes('تصفير') || txt === '⌫' || txt === '←') {
        if (btn.dataset.laithBackHooked) return;
        btn.dataset.laithBackHooked = '1';
        ['pointerdown', 'touchstart', 'mousedown', 'click'].forEach(evName => {
          btn.addEventListener(evName, applyBackspace, true);
        });
      }
    });
  }

  hookClearButtons();
  const observer = new MutationObserver(hookClearButtons);
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
  });
})();
