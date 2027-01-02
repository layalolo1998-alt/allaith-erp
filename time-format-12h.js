/**
 * time-format-12h.js
 * أداة تحويل عرض الوقت في برنامج الليث لتصنيع المفروشات (allaith-erp)
 * من نظام 24 ساعة (مثل 16:57) إلى نظام 12 ساعة (مثل 4:57 م / 9:00 ص)
 * تعمل تلقائياً على العرض فقط دون التأثير على الحسابات الداخلية أو قاعدة بيانات Supabase.
 */
(function () {
  'use strict';

  /**
   * دالة تحويل أي وقت بصيغة 24 ساعة (HH:MM) إلى 12 ساعة (ص / م)
   */
  function formatTime12h(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return timeStr;
    return timeStr.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, function (match, hStr, mStr) {
      let h = parseInt(hStr, 10);
      const period = h >= 12 ? 'م' : 'ص';
      h = h % 12;
      if (h === 0) h = 12;
      return h + ':' + mStr + ' ' + period;
    });
  }

  /**
   * دالة فحص النصوص داخل الصفحة وتحديث أي وقت ظاهر للمستخدم تلقائياً
   */
  function convertTimesInNode(root) {
    if (!root) return;

    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          if (!node.parentElement) return NodeFilter.FILTER_REJECT;
          const tag = node.parentElement.tagName;
          // تجاهل الأكواد، الحقول، والمدخلات حتى لا تتأثر البيانات والحسابات
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'OPTION') {
            return NodeFilter.FILTER_REJECT;
          }
          // تجاهل أي نص سبق تحويله (يحتوي بالفعل على ص أو م بعد الوقت)
          const text = node.nodeValue || '';
          if (!/\b([01]?\d|2[0-3]):([0-5]\d)\b/.test(text)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (/\b([01]?\d|2[0-3]):([0-5]\d)\s*(ص|م)/.test(text)) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      },
      false
    );

    let currentNode;
    const nodesToUpdate = [];
    while ((currentNode = walker.nextNode())) {
      nodesToUpdate.push(currentNode);
    }

    nodesToUpdate.forEach(function (node) {
      const original = node.nodeValue;
      // حماية الأوقات التي سبق أن تحتوي على ص/م
      const updated = original.replace(/\b([01]?\d|2[0-3]):([0-5]\d)(?!\s*(?:ص|م))\b/g, function (match, hStr, mStr) {
        let h = parseInt(hStr, 10);
        const period = h >= 12 ? 'م' : 'ص';
        h = h % 12;
        if (h === 0) h = 12;
        return h + ':' + mStr + ' ' + period;
      });
      if (updated !== original) {
        node.nodeValue = updated;
      }
    });
  }

  // إتاحة الدالة للاستخدام المباشر إن لزم
  window.formatTime12h = formatTime12h;

  // تشغيل التحويل عند تحميل الصفحة
  function init() {
    convertTimesInNode(document.body);

    // مراقبة أي تحديثات ديناميكية (مثل تأكيدات الحضور والمزامنة من Supabase)
    const observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) {
            convertTimesInNode(node);
          } else if (node.nodeType === 3) {
            convertTimesInNode(node.parentElement);
          }
        });
        if (mutation.type === 'characterData' && mutation.target.parentElement) {
          convertTimesInNode(mutation.target.parentElement);
        }
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
