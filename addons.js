(function () {
  'use strict';

  const historyStack = [];
  const MAX_HISTORY = 30;

  function findDrawingCanvas() {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    if (!canvases.length) return null;
    canvases.sort((a, b) => (b.width * b.height) - (a.width * a.height));
    return canvases[0];
  }

  function saveSnapshot(canvas) {
    if (!canvas || canvas.width === 0 || canvas.height === 0) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const last = historyStack[historyStack.length - 1];
      if (last !== dataUrl) {
        historyStack.push(dataUrl);
        if (historyStack.length > MAX_HISTORY) historyStack.shift();
      }
    } catch (_) {}
  }

  function restorePreviousSnapshot(canvas) {
    if (!canvas || historyStack.length === 0) return false;
    historyStack.pop();
    const prevUrl = historyStack[historyStack.length - 1];
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    if (!prevUrl) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return true;
    }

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
      saveSnapshot(canvas);
      canvas.addEventListener('pointerdown', () => saveSnapshot(canvas), true);
      canvas.addEventListener('pointerup', () => {
        setTimeout(() => saveSnapshot(canvas), 40);
      }, true);
    }

    document.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt === 'مسح' && !btn.dataset.laithClearStepHooked) {
        btn.dataset.laithClearStepHooked = '1';
        btn.addEventListener('click', (e) => {
          const targetCanvas = findDrawingCanvas();
          if (!targetCanvas || historyStack.length <= 1) return;
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          restorePreviousSnapshot(targetCanvas);
        }, true);
      }
    });
  }

  bindCanvasAndEraser();
  new MutationObserver(bindCanvasAndEraser).observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
  });
})();
