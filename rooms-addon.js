/* === إضافات قسم نجارة الغرف والنجارة العامة (قائمة قطع + مواصفات + ملاحظة الفني بواتساب + تأكيد التسليم) === */
(function () {
  'use strict';

  const ROOM_DATA_KEY = 'laith_rooms_checklist_meta';
  const TECH_NOTES_KEY = 'laith_tech_notifications_log';
  const ADMIN_WA_NUMBER = '963936501473'; // رقم واتساب الإدارة (أبو ليث)

  const DEFAULT_PIECES = [
    { key: 'bed', label: 'التخت' },
    { key: 'closet', label: 'الخزانة' },
    { key: 'nightstands', label: 'الكومودينات (2)' },
    { key: 'dresser', label: 'التسريحة والمراية' },
    { key: 'sajlouna', label: 'السجلونة / الباف' }
  ];

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function isRoomsSection() {
    const t = (document.body.innerText || '');
    return t.includes('نجارة غرف ونجارة عامة') || t.includes('غرفة نوم');
  }

  function getOrderCodeFromCard(card) {
    const txt = (card.textContent || '');
    const mSeq = txt.match(/\b(L\d+)\b/i);
    if (mSeq) return mSeq[1].toUpperCase();
    const mOrd = txt.match(/ORD-\d+#?/i);
    if (mOrd) return mOrd[0].toUpperCase();
    return 'ROOM-' + Math.abs((txt.slice(0, 40).split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0)));
  }

  function enhanceRoomCard(card) {
    if (card.querySelector('.laith-room-addon-box')) return;

    const code = getOrderCodeFromCard(card);
    const allData = loadJson(ROOM_DATA_KEY, {});
    if (!allData[code]) {
      allData[code] = { pieces: {}, model: '', color: '', hardware: '' };
    }
    const state = allData[code];

    const box = document.createElement('div');
    box.className = 'laith-room-addon-box';
    box.style.cssText = 'margin:10px 0;padding:10px;border-radius:12px;background:#020617;border:1px solid #334155;direction:rtl;font-family:inherit;font-size:12px;color:#f8fafc;';

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid #1e293b;padding-bottom:6px;">
        <strong style="color:#fbbf24;">🛏️ متابعة قطع الغرفة (${code})</strong>
        <span class="lr-progress" style="font-size:11px;color:#34d399;font-weight:bold;"></span>
      </div>

      <div class="lr-pieces" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;margin-bottom:10px;">
        ${DEFAULT_PIECES.map(p => `
          <label style="display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;background:#0b1220;border:1px solid ${state.pieces[p.key] ? '#10b981' : '#334155'};cursor:pointer;">
            <input type="checkbox" data-piece="${p.key}" ${state.pieces[p.key] ? 'checked' : ''} style="accent-color:#10b981;width:15px;height:15px;" />
            <span style="color:${state.pieces[p.key] ? '#34d399' : '#e2e8f0'};font-weight:${state.pieces[p.key] ? 'bold' : 'normal'};">${p.label}</span>
          </label>
        `).join('')}
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px;margin-bottom:10px;">
        <input type="text" class="lr-model" placeholder="الموديل (مثلاً 5)" value="${state.model || ''}" style="padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
        <input type="text" class="lr-color" placeholder="لون اللامايكا/الخشب" value="${state.color || ''}" style="padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
        <input type="text" class="lr-hw" placeholder="سكك / مفصلات" value="${state.hardware || ''}" style="padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;border-top:1px solid #1e293b;padding-top:8px;">
        <input type="text" class="lr-note-inp" placeholder="ملاحظة النجار / طلب نقص للإدارة..." style="flex:1;min-width:160px;padding:7px 9px;border-radius:8px;border:1px solid #f59e0b;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
        <button type="button" class="lr-send-btn" style="padding:7px 11px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;font-size:11px;cursor:pointer;white-space:nowrap;">📩 إشعار + واتساب</button>
      </div>
      <div class="lr-msg" style="margin-top:4px;font-size:10px;color:#34d399;"></div>
    `;

    // إدراج الصندوق داخل البطاقة فوق أزرار التحكم السفلية
    const deliverBtn = Array.from(card.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('تم التسليم للعميل') || (b.textContent || '').includes('حذف من الورشة')
    );
    if (deliverBtn && deliverBtn.parentElement && deliverBtn.parentElement.parentElement) {
      deliverBtn.parentElement.parentElement.insertBefore(box, deliverBtn.parentElement);
    } else {
      card.appendChild(box);
    }

    function updateProgress() {
      const done = DEFAULT_PIECES.filter(p => state.pieces[p.key]).length;
      const pct = Math.round((done / DEFAULT_PIECES.length) * 100);
      box.querySelector('.lr-progress').textContent = `${done}/${DEFAULT_PIECES.length} قطعة (${pct}%)`;
    }
    updateProgress();

    // حفظ مربعات القطع
    box.querySelectorAll('input[data-piece]').forEach(chk => {
      chk.onchange = () => {
        state.pieces[chk.dataset.piece] = chk.checked;
        allData[code] = state;
        saveJson(ROOM_DATA_KEY, allData);
        const lbl = chk.closest('label');
        const sp = lbl.querySelector('span');
        lbl.style.borderColor = chk.checked ? '#10b981' : '#334155';
        sp.style.color = chk.checked ? '#34d399' : '#e2e8f0';
        sp.style.fontWeight = chk.checked ? 'bold' : 'normal';
        updateProgress();
      };
    });

    // حفظ حقول الموديل واللون والهاردوير
    const saveFields = () => {
      state.model = box.querySelector('.lr-model').value.trim();
      state.color = box.querySelector('.lr-color').value.trim();
      state.hardware = box.querySelector('.lr-hw').value.trim();
      allData[code] = state;
      saveJson(ROOM_DATA_KEY, allData);
    };
    box.querySelector('.lr-model').addEventListener('change', saveFields);
    box.querySelector('.lr-color').addEventListener('change', saveFields);
    box.querySelector('.lr-hw').addEventListener('change', saveFields);

    // زر إرسال إشعار النجار (حفظ محلي + فتح واتساب أبو ليث)
    box.querySelector('.lr-send-btn').onclick = () => {
      const note = box.querySelector('.lr-note-inp').value.trim();
      if (!note) return;

      const logs = loadJson(TECH_NOTES_KEY, []);
      logs.unshift({
        order: code,
        note,
        time: new Date().toLocaleString('ar-SY')
      });
      saveJson(TECH_NOTES_KEY, logs.slice(0, 100));

      const doneList = DEFAULT_PIECES.filter(p => state.pieces[p.key]).map(p => p.label).join('، ') || 'لا يوجد بعد';
      const waText = [
        `🔔 *إشعار من قسم نجارة الغرف — طلبية ${code}*`,
        state.model ? `• الموديل: ${state.model}` : '',
        `• المنجز حتى الآن: ${doneList}`,
        `• الملاحظة / الطلب: *${note}*`
      ].filter(Boolean).join('\n');

      box.querySelector('.lr-note-inp').value = '';
      box.querySelector('.lr-msg').textContent = '✓ تم حفظ الإشعار وفتح واتساب الإدارة.';
      window.open(`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(waText)}`, '_blank');
    };
  }

  function protectDeliverButtons() {
    document.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt.includes('تم التسليم للعميل') && !btn.dataset.laithConfirmed) {
        btn.dataset.laithConfirmed = '1';
        btn.addEventListener('click', function (e) {
          if (!window.confirm('هل أنت متأكد من تسليم هذه الغرفة للعميل وإغلاقها؟')) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
          }
        }, true);
      }
    });
  }

  function scanRoomCards() {
    if (!isRoomsSection()) return;
    protectDeliverButtons();

    const candidates = Array.from(document.querySelectorAll('div')).filter(el => {
      const t = (el.textContent || '');
      return (t.includes('ORD-') || /\bL\d+\b/.test(t)) && t.includes('غرفة نوم') && el.children.length >= 2 && t.length > 80 && t.length < 1800;
    });

    candidates.forEach(card => {
      // تجنّب الحاويات الخارجية الكبيرة
      if (card.parentElement && candidates.includes(card.parentElement)) return;
      enhanceRoomCard(card);
    });
  }

  setInterval(scanRoomCards, 1500);
  setTimeout(scanRoomCards, 700);
})();
