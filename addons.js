(function () {
  'use strict';

  const historyStack = [];
  const MAX_HISTORY = 40;
  let lastSavedUrl = '';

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
      if (dataUrl && dataUrl !== lastSavedUrl) {
        historyStack.push(dataUrl);
        lastSavedUrl = dataUrl;
        if (historyStack.length > MAX_HISTORY) historyStack.shift();
      }
    } catch (_) {}
  }

  function restorePreviousSnapshot(canvas) {
    if (!canvas || historyStack.length <= 1) return false;
    historyStack.pop();
    const prevUrl = historyStack[historyStack.length - 1];
    lastSavedUrl = prevUrl || '';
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

      ['pointerup', 'mouseup', 'touchend', 'click'].forEach(ev => {
        canvas.addEventListener(ev, () => {
          setTimeout(() => saveSnapshot(canvas), 80);
        }, true);
      });
    }

    document.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt === 'مسح' && !btn.dataset.laithClearStepHooked) {
        btn.dataset.laithClearStepHooked = '1';
        const handler = (e) => {
          const targetCanvas = findDrawingCanvas();
          if (!targetCanvas || historyStack.length <= 1) return;
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          restorePreviousSnapshot(targetCanvas);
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
