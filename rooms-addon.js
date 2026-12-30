/* === إضافات كل الأقسام (موعد التسليم + إشعارات) + تفصيل تكلفة كل مادة + بنود القماش المتعددة + مزامنة كل الطلبيات (L1/L2) === */
(function () {
  'use strict';

  const ROOM_DATA_KEY = 'laith_rooms_checklist_meta';
  const TECH_NOTES_KEY = 'laith_tech_notifications_log';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ORDER_MAP_KEY = 'laith_order_seq_map';
  const ADMIN_WA_NUMBER = '963936501473';

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function isOrdersPage() {
    return document.querySelectorAll('article, .panel').length > 0;
  }

  function mapToSeqId(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '');
    if (/^L\d+$/.test(clean)) return clean;
    const map = loadJson(ORDER_MAP_KEY, {});
    return map[clean] || clean;
  }

  function getOrderCodeFromCard(card) {
    const txt = (card.textContent || '');
    const mSeq = txt.match(/\b(L\d+)\b/i);
    if (mSeq) return mSeq[1].toUpperCase();
    const mOrd = txt.match(/ORD-\d+#?/i);
    if (mOrd) return mapToSeqId(mOrd[0]);
    return 'ITEM-' + Math.abs((txt.slice(0, 40).split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0)));
  }

  function detectStageFromCard(card) {
    const t = (card.textContent || '');
    if (t.includes('نجارة غرف') || t.includes('غرفة نوم')) return 'نجارة الغرف';
    if (t.includes('نجارة الطقومة')) return 'نجارة الطقومة';
    if (t.includes('قسم التنجيد') || t.includes('التنجيد')) return 'قسم التنجيد';
    if (t.includes('مستودع التجهيز')) return 'مستودع التجهيز والتسليم';
    if (t.includes('صالة المبيع') || t.includes('صالة المعمل')) return 'صالة المبيع';
    if (t.includes('تم التسليم')) return 'تم التسليم للعميل';
    return 'قيد العمل';
  }

  function extractCustomerName(card) {
    const clone = card.cloneNode(true);
    clone.querySelectorAll('.laith-admin-private-box, .laith-room-addon-box').forEach(el => el.remove());

    const lines = (clone.textContent || '')
      .split('\n')
      .map(s => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const hit = lines.find(l => l.includes('•') && /09\d{8}/.test(l) && !l.includes('خاص بالإدارة'));
    if (hit) {
      const namePart = hit.split('•')[0].trim();
      if (namePart && !/^L\d+#?$/i.test(namePart)) return namePart;
    }

    const skip = [
      'غرفة نوم', 'طقم سبور', 'طقم زاوية', 'صالون ملكي', 'تفصيل على الطلب', 'الإجمالي', 'ملاحظة', 'قيد العمل',
      'الإنجاز', 'خصم مواد', 'خاص بالإدارة', 'متابعة قطع', 'موعد التسليم',
      'لا يوجد رقم', 'تعديل', 'واتساب', 'أجرة الفني', 'الخشب', 'الإسفنج',
      'تفصيل التكلفة', 'لامايكا', 'تم التسليم', 'حذف من الورشة', 'إرجاع للقسم',
      'تحويل للتنجيد', 'صالة المعمل', 'مستودع التجهيز', 'إيقاف مؤقت'
    ];

    const found = lines.find(l =>
      l.length > 2 &&
      l.length < 35 &&
      !l.includes('#') &&
      !l.includes('$') &&
      !l.includes('ل.س') &&
      !l.includes('ORD-') &&
      !/^L\d+#?$/i.test(l) &&
      !/\bL\d+\b/i.test(l) &&
      !/09\d{8}/.test(l) &&
      !/\d{4}/.test(l) &&
      !skip.some(k => l.includes(k))
    );

    return found || '';
  }

  function extractPhone(card) {
    const m = (card.innerText || '').match(/09\d{8}/);
    return m ? m[0] : '';
  }

  function syncOrderToAdmin(code, customer, phone, dueDate, noteText, stageLabel) {
    const cleanCode = mapToSeqId(code);
    let list = loadJson(ORDERS_TRACK_KEY, []);

    list = list.filter(o => {
      const oCode = mapToSeqId(o.code);
      if (oCode !== cleanCode) return true;
      return o.code.toUpperCase() === cleanCode.toUpperCase();
    });

    const isGoodName = customer && customer !== 'زبون' && !customer.includes('خاص بالإدارة') && !/^L\d+#?$/i.test(customer) && !customer.includes('#');
    const idx = list.findIndex(o => mapToSeqId(o.code) === cleanCode);

    if (idx >= 0) {
      list[idx].code = cleanCode;
      if (isGoodName) {
        list[idx].customer = customer;
      } else if ((list[idx].customer || '').includes('خاص بالإدارة') || (list[idx].customer || '').includes('#')) {
        list[idx].customer = 'زبون';
      }
      if (phone && !list[idx].phone) list[idx].phone = phone;
      if (dueDate !== undefined && dueDate !== '') list[idx].dueDate = dueDate;
      if (noteText) list[idx].notes = noteText;
      if (stageLabel) list[idx].stage = stageLabel;
      list[idx].updatedAt = new Date().toLocaleDateString('en-CA');
    } else {
      list.unshift({
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
        code: cleanCode,
        customer: isGoodName ? customer : 'زبون',
        phone: phone || '',
        dueDate: dueDate || '',
        stage: stageLabel || 'قيد العمل',
        notes: noteText || '',
        updatedAt: new Date().toLocaleDateString('en-CA')
      });
    }
    saveJson(ORDERS_TRACK_KEY, list);
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    if (isNaN(target.getTime())) return null;
    return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  }

  function enhanceOrderCard(card) {
    if (card.querySelector('.laith-room-addon-box')) return;

    const code = getOrderCodeFromCard(card);
    const customer = extractCustomerName(card);
    const phone = extractPhone(card);
    const stageLabel = detectStageFromCard(card);

    const allData = loadJson(ROOM_DATA_KEY, {});
    if (!allData[code]) {
      allData[code] = { dueDate: '' };
    }
    const state = allData[code];

    const tracked = loadJson(ORDERS_TRACK_KEY, []).find(o => mapToSeqId(o.code) === code);
    if (tracked && tracked.dueDate && !state.dueDate) {
      state.dueDate = tracked.dueDate;
    }

    syncOrderToAdmin(code, customer, phone, state.dueDate || '', '', stageLabel);

    const box = document.createElement('div');
    box.className = 'laith-room-addon-box';
    box.style.cssText = 'margin:8px 0;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #334155;direction:rtl;font-family:inherit;font-size:12px;color:#f8fafc;';

    box.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <label style="display:flex;align-items:center;gap:6px;font-weight:bold;color:#fde68a;font-size:11px;">
          📅 موعد التسليم:
          <input type="date" class="lr-due-date" value="${state.dueDate || ''}" style="padding:4px 7px;border-radius:6px;border:1px solid #f59e0b;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
        </label>
        <span class="lr-due-badge" style="font-size:11px;font-weight:bold;"></span>
      </div>

      <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
        <input type="text" class="lr-note-inp" placeholder="ملاحظة الفني / طلب نقص للإدارة..." style="flex:1;min-width:150px;padding:6px 8px;border-radius:7px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:11px;" />
        <button type="button" class="lr-send-btn" style="padding:6px 10px;border-radius:7px;border:none;background:#22c55e;color:#020617;font-weight:bold;font-size:11px;cursor:pointer;white-space:nowrap;">📩 إشعار + واتساب</button>
      </div>
      <div class="lr-msg" style="margin-top:4px;font-size:10px;color:#34d399;"></div>
    `;

    const deliverBtn = Array.from(card.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('تم التسليم للعميل') ||
      (b.textContent || '').includes('حذف من الورشة') ||
      (b.textContent || '').includes('التفاصيل ونقل القسم')
    );
    if (deliverBtn && deliverBtn.parentElement && deliverBtn.parentElement !== card) {
      deliverBtn.parentElement.parentElement.insertBefore(box, deliverBtn.parentElement);
    } else if (deliverBtn && deliverBtn.parentElement === card) {
      card.insertBefore(box, deliverBtn);
    } else {
      card.appendChild(box);
    }

    function updateDueBadge() {
      const badge = box.querySelector('.lr-due-badge');
      const diff = daysUntil(state.dueDate);
      if (diff === null) {
        badge.textContent = 'لم يُحدد الموعد';
        badge.style.color = '#94a3b8';
      } else if (diff < 0) {
        badge.textContent = `🔴 متأخرة (${Math.abs(diff)} يوم)`;
        badge.style.color = '#fca5a5';
      } else if (diff === 0) {
        badge.textContent = '🔴 التسليم اليوم!';
        badge.style.color = '#fca5a5';
      } else if (diff <= 4) {
        badge.textContent = `⚠️ باقي ${diff} ${diff === 1 ? 'يوم' : 'أيام'}`;
        badge.style.color = '#fde68a';
      } else {
        badge.textContent = `✓ باقي ${diff} يوم`;
        badge.style.color = '#34d399';
      }
    }

    updateDueBadge();

    box.querySelector('.lr-due-date').addEventListener('change', (e) => {
      state.dueDate = e.target.value;
      allData[code] = state;
      saveJson(ROOM_DATA_KEY, allData);
      syncOrderToAdmin(code, customer, phone, state.dueDate, '', stageLabel);
      updateDueBadge();
    });

    box.querySelector('.lr-send-btn').onclick = () => {
      const note = box.querySelector('.lr-note-inp').value.trim();
      if (!note) return;

      const logs = loadJson(TECH_NOTES_KEY, []);
      logs.unshift({ order: code, note, time: new Date().toLocaleString('ar-SY') });
      saveJson(TECH_NOTES_KEY, logs.slice(0, 100));

      syncOrderToAdmin(code, customer, phone, state.dueDate, note, stageLabel);

      const waText = [
        `🔔 *إشعار من ${stageLabel} — طلبية ${code}*`,
        state.dueDate ? `• موعد التسليم: ${state.dueDate}` : '',
        `• الملاحظة / الطلب: *${note}*`
      ].filter(Boolean).join('\n');

      box.querySelector('.lr-note-inp').value = '';
      box.querySelector('.lr-msg').textContent = '✓ تم حفظ الإشعار وربطه بالإدارة وفتح واتساب.';
      window.open(`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(waText)}`, '_blank');
    };
  }

  function protectDeliverButtons() {
    document.querySelectorAll('button').forEach(btn => {
      const txt = (btn.textContent || '').trim();
      if (txt.includes('تم التسليم للعميل') && !btn.dataset.laithConfirmed) {
        btn.dataset.laithConfirmed = '1';
        btn.addEventListener('click', function (e) {
          if (!window.confirm('هل أنت متأكد من تسليم هذه الطلبية للعميل وإغلاقها؟')) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
          }
        }, true);
      }
    });
  }

  function scanAllOrderCards() {
    if (!isOrdersPage()) return;
    protectDeliverButtons();

    // يدعم كل بطاقات الطلبيات في كل الأقسام (غرف نوم، طقومة سبور، صالونات، تنجيد، إدارة)
    const candidates = Array.from(document.querySelectorAll('article.panel, div.panel')).filter(el => {
      const t = (el.textContent || '');
      const hasOrderCode = t.includes('ORD-') || /\bL\d+\b/i.test(t);
      const isOrderCard = t.includes('تفصيل التكلفة') || t.includes('صور ورسومات') || t.includes('التفاصيل ونقل القسم') || t.includes('خصم مواد من المستودع');
      return hasOrderCode && isOrderCard && t.length > 80 && t.length < 2400;
    });

    candidates.forEach(card => {
      if (card.parentElement && candidates.includes(card.parentElement)) return;
      enhanceOrderCard(card);
    });
  }

  setInterval(scanAllOrderCards, 1500);
  setTimeout(scanAllOrderCards, 700);
})();

/* === تفصيل تكلفة كل مادة مخصومة من المستودع لحالها (نجارة + تنجيد + إدارة) === */
(function () {
  'use strict';

  function getDb() {
    return (window.LAITH_CORE && window.LAITH_CORE.getDb && window.LAITH_CORE.getDb()) || window.db || null;
  }

  function formatMoney(val) {
    const db = getDb();
    const num = Number(val || 0);
    if (db && db.admin && db.admin.currency === 'SYP') {
      const rate = Math.max(1, Number(db.admin.fxRate || 15000));
      return Math.round(num * rate).toLocaleString('en-US') + ' ل.س';
    }
    return '$' + (Number.isInteger(num) ? num.toLocaleString('en-US') : num.toFixed(2));
  }

  function findOrderForCard(card, db) {
    const uploadEl = card.querySelector('[data-order-upload], [data-consume-btn], [data-open-lb], [data-edit-order]');
    if (uploadEl) {
      const realId = uploadEl.dataset.orderUpload || uploadEl.dataset.consumeBtn || uploadEl.dataset.openLb || uploadEl.dataset.editOrder;
      if (realId) {
        const found = db.orders.find(o => o.id === realId);
        if (found) return found;
      }
    }
    const txt = (card.textContent || '').replace(/\s+/g, ' ');
    const m = txt.match(/(ORD-\d+|L\d+)/i);
    if (m) {
      const found = db.orders.find(o => o.id && o.id.toUpperCase() === m[1].toUpperCase());
      if (found) return found;
    }
    return null;
  }

  function enhanceCostBreakdowns() {
    const db = getDb();
    if (!db || !Array.isArray(db.orders)) return;

    const session = window.LAITH_CORE && window.LAITH_CORE.getSession ? window.LAITH_CORE.getSession() : null;
    if (session && session.type !== 'admin') return;

    document.querySelectorAll('.cost-breakdown-box').forEach(box => {
      const card = box.closest('article, .panel');
      if (!card) return;

      const order = findOrderForCard(card, db);
      if (!order) return;

      const consumed = Array.isArray(order.consumed) ? order.consumed : [];
      const extra = Number((order.financials && order.financials.extraCostUsd) || 0);
      const wage = Number((order.financials && order.financials.wageUsd) || 0);

      const sig = JSON.stringify({ c: consumed, e: extra, w: wage, cur: db.admin?.currency, fx: db.admin?.fxRate });
      if (box.dataset.laithCostSig === sig) return;

      let matsTotal = 0;
      const rowsHtml = consumed.map(item => {
        const inv = (db.inventory || []).find(m => m.id === item.matId || m.name === item.name);
        const unitPrice = inv ? Number(inv.unitPrice || 0) : Number(item.unitPrice || 0);
        const qty = Number(item.qty || 0);
        const lineTotal = Number((qty * unitPrice).toFixed(2));
        matsTotal += lineTotal;

        return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-bottom:1px dashed rgba(148,163,184,0.18);">
            <span>• <strong>${inv ? inv.name : item.name}</strong> <span style="color:#94a3b8;">(${qty} ${inv ? inv.unit : (item.unit || '')})</span></span>
            <strong style="color:#fbbf24;white-space:nowrap;">${formatMoney(lineTotal)}</strong>
          </div>
        `;
      }).join('');

      const grandTotal = Number((matsTotal + extra + wage).toFixed(2));

      box.innerHTML = `
        <div class="bold" style="color:var(--gold-300);margin-bottom:4px;">💰 تفصيل التكلفة:</div>
        ${rowsHtml || '<div style="color:#94a3b8;">لم تُخصم مواد بعد</div>'}
        ${extra > 0 ? `<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed rgba(148,163,184,0.18);"><span>• إضافي / مصاريف أخرى</span><strong style="color:#fbbf24;">${formatMoney(extra)}</strong></div>` : ''}
        <div class="flex-between" style="padding-top:6px;margin-top:4px;border-top:1px solid var(--border-subtle);">
          <span>أجرة الفني: <strong>${formatMoney(wage)}</strong></span>
          <strong style="color:#fda4af;font-size:12px;">الإجمالي: ${formatMoney(grandTotal)}</strong>
        </div>
      `;

      box.dataset.laithCostSig = sig;
    });
  }

  setInterval(enhanceCostBreakdowns, 800);
  setTimeout(enhanceCostBreakdowns, 400);
})();

/* === ترتيب ملاحظات التنجيد والألوان تحت بعض بأسطر واضحة === */
(function () {
  'use strict';

  function formatDeptNotesMultiline() {
    document.querySelectorAll('.dept-notes-strip div').forEach(div => {
      if (div.dataset.laithMultiline === '1') return;
      const txt = div.textContent || '';
      if (!txt.includes('ملاحظة التنجيد:')) return;

      const span = div.querySelector('span');
      if (!span) return;

      const raw = (span.textContent || '').trim();
      if (!raw.includes('|') && !raw.includes('—')) {
        div.dataset.laithMultiline = '1';
        return;
      }

      const lines = raw
        .split(/\s*(?:\||—)\s*/)
        .map(s => s.trim())
        .filter(Boolean);

      if (lines.length > 1) {
        span.innerHTML = lines
          .map(line => `<div style="margin-top:3px;padding-right:8px;border-right:2px solid #10b981;">• ${line}</div>`)
          .join('');
      }
      div.dataset.laithMultiline = '1';
    });
  }

  setInterval(formatDeptNotesMultiline, 800);
  setTimeout(formatDeptNotesMultiline, 400);
})();

/* === نظام بنود القماش والألوان المتعددة في فورم الطلبية (بدون عدد أمتار) === */
(function () {
  'use strict';

  const FABRIC_META_KEY = 'laith_order_fabric_rows_v2';
  const PART_SUGGESTIONS = [
    'اللون الأساسي للطقم',
    'أمام الطقم',
    'باقي الطقم',
    'المخدات',
    'برجير / مفرد',
    'التابورية / الشيزلونغ'
  ];

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }
  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function createFabricRowHtml(data = {}) {
    const part = data.part || '';
    const code = data.code || '';
    const color = data.color || '';
    const qty = data.qty || '';
    return `
      <div class="laith-fab-row" style="display:grid;grid-template-columns:1.3fr 0.9fr 0.8fr 0.9fr auto;gap:6px;align-items:center;margin-top:6px;">
        <input list="laithFabPartsList" type="text" class="inp lf-part" value="${part}" placeholder="المكان (أساسي، مخدات...)" style="padding:6px 8px;font-size:11px;" />
        <input type="text" class="inp ltr lf-code" value="${code}" placeholder="الكود (1992)" style="padding:6px 6px;font-size:11px;text-align:center;" />
        <input type="text" class="inp ltr lf-color" value="${color}" placeholder="اللون (16)" style="padding:6px 6px;font-size:11px;text-align:center;" />
        <input type="text" class="inp lf-qty" value="${qty}" placeholder="العدد (مثال: 4)" style="padding:6px 6px;font-size:11px;text-align:center;" />
        <button type="button" class="lf-del-row" title="حذف السطر" style="padding:6px 8px;border-radius:8px;border:1px solid #ef4444;background:#450a0a;color:#fca5a5;font-size:11px;font-weight:bold;cursor:pointer;">✕</button>
      </div>
    `;
  }

  function injectFabricBuilderIntoOrderModal() {
    const uphInput = document.getElementById('ordNoteUphInput');
    if (!uphInput || document.getElementById('laithFabricBuilderBox')) return;

    const container = uphInput.closest('.stack-sm');
    if (!container) return;

    const box = document.createElement('div');
    box.id = 'laithFabricBuilderBox';
    box.style.cssText = 'margin-top:10px;padding-top:10px;border-top:1px dashed rgba(251,191,36,0.4);';
    box.innerHTML = `
      <datalist id="laithFabPartsList">
        ${PART_SUGGESTIONS.map(p => `<option value="${p}"></option>`).join('')}
      </datalist>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
        <span class="xs bold" style="color:#6ee7b7;">🧵 توزيع أقمشة وألوان التنجيد (كود + لون + عدد):</span>
        <button type="button" id="laithAddFabRowBtn" class="btn btn-xs btn-emerald">+ إضافة لون / جزء آخر</button>
      </div>
      <div id="laithFabRowsHost"></div>
    `;
    container.appendChild(box);

    const rowsHost = box.querySelector('#laithFabRowsHost');

    function addRow(data = {}) {
      const wrap = document.createElement('div');
      wrap.innerHTML = createFabricRowHtml(data).trim();
      const rowEl = wrap.firstElementChild;
      rowEl.querySelector('.lf-del-row').onclick = () => rowEl.remove();
      rowsHost.appendChild(rowEl);
    }

    box.querySelector('#laithAddFabRowBtn').onclick = () => addRow();

    const editIdEl = document.getElementById('editOrderIdInput');
    const syncLoad = () => {
      rowsHost.innerHTML = '';
      const id = (editIdEl && editIdEl.value.trim()) || '';
      const all = loadJson(FABRIC_META_KEY, {});
      const savedRows = id && Array.isArray(all[id]) ? all[id] : [];
      if (savedRows.length > 0) {
        savedRows.forEach(r => addRow(r));
      } else {
        addRow({ part: 'اللون الأساسي للطقم' });
      }
    };

    const modal = document.getElementById('orderModalBackdrop');
    if (modal) {
      const obs = new MutationObserver(() => {
        if (!modal.classList.contains('hidden')) setTimeout(syncLoad, 60);
      });
      obs.observe(modal, { attributes: true, attributeFilter: ['class'] });
    }

    const form = document.getElementById('orderEditorForm');
    if (form && !form.dataset.laithFabricV2Hooked) {
      form.dataset.laithFabricV2Hooked = '1';
      form.addEventListener('submit', () => {
        const rowsData = [];
        const textParts = [];

        rowsHost.querySelectorAll('.laith-fab-row').forEach(r => {
          const part = (r.querySelector('.lf-part')?.value || '').trim();
          const code = (r.querySelector('.lf-code')?.value || '').trim();
          const color = (r.querySelector('.lf-color')?.value || '').trim();
          const qty = (r.querySelector('.lf-qty')?.value || '').trim();
          if (!code && !color && !qty) return;

          rowsData.push({ part, code, color, qty });
          const pieces = [
            part ? `${part}:` : '',
            code ? `كود ${code}` : '',
            color ? `لون ${color}` : '',
            qty ? `(${qty})` : ''
          ].filter(Boolean).join(' ');
          if (pieces) textParts.push(pieces);
        });

        if (rowsData.length === 0) return;

        const summary = textParts.join(' | ');
        const curNote = (uphInput.value || '').trim();
        if (!curNote.includes(summary)) {
          uphInput.value = curNote ? `${summary} — ${curNote}` : summary;
        }

        const editId = (editIdEl && editIdEl.value.trim()) || '';
        const db = (window.LAITH_CORE && window.LAITH_CORE.getDb && window.LAITH_CORE.getDb()) || window.db;
        const targetId = editId || (db && Array.isArray(db.orders) ? ('ORD-' + (705 + db.orders.length)) : '');
        if (targetId) {
          const all = loadJson(FABRIC_META_KEY, {});
          all[targetId] = rowsData;
          saveJson(FABRIC_META_KEY, all);
        }
      }, true);
    }
  }

  setInterval(injectFabricBuilderIntoOrderModal, 700);
  setTimeout(injectFabricBuilderIntoOrderModal, 300);
})();

/* === مزامنة كل الطلبيات مع تحويل ORD- إلى L1/L2/L3 ومنع التكرار === */
(function () {
  'use strict';

  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ORDER_MAP_KEY = 'laith_order_seq_map';
  const STAGE_AR = {
    sofa_carpentry: 'نجارة الطقومة',
    room_carpentry: 'نجارة الغرف',
    upholstery: 'قسم التنجيد',
    inv_ready: 'مستودع التجهيز والتسليم',
    showroom: 'صالة المبيع',
    delivered: 'تم التسليم للعميل'
  };

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }
  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function toSeqCode(rawId) {
    const clean = String(rawId || '').trim().toUpperCase().replace(/\s+/g, '');
    if (/^L\d+$/.test(clean)) return clean;
    const map = loadJson(ORDER_MAP_KEY, {});
    if (map[clean]) return map[clean];

    const usedNums = Object.values(map)
      .map(v => parseInt(String(v).replace(/^L/i, ''), 10))
      .filter(n => !isNaN(n));
    const nextNum = usedNums.length ? Math.max(...usedNums) + 1 : 1;
    const newCode = 'L' + nextNum;
    map[clean] = newCode;
    saveJson(ORDER_MAP_KEY, map);
    return newCode;
  }

  function syncAllOrdersToTracker() {
    const db = (window.LAITH_CORE && window.LAITH_CORE.getDb && window.LAITH_CORE.getDb()) || window.db;
    if (!db || !Array.isArray(db.orders)) return;

    let list = loadJson(ORDERS_TRACK_KEY, []);
    const beforeLen = list.length;
    list = list.filter(x => !/^ORD-\d+$/i.test(String(x.code || '').trim()));
    let changed = list.length !== beforeLen;

    db.orders.forEach(o => {
      if (!o || !o.id) return;
      const code = toSeqCode(o.id);
      const stageLabel = STAGE_AR[o.stage] || o.stage || 'قيد العمل';
      const cust = o.customerName || 'زبون';
      const phone = o.phone || '';
      const dueDate = o.deliveryDate || '';
      const notes = (o.deptNotes && (o.deptNotes.upholstery || o.deptNotes.sofa || o.deptNotes.room)) || o.specs || '';

      const idx = list.findIndex(x => String(x.code || '').toUpperCase() === code);
      if (idx >= 0) {
        if (list[idx].stage !== stageLabel || (dueDate && list[idx].dueDate !== dueDate) || (cust !== 'زبون' && list[idx].customer !== cust)) {
          list[idx].stage = stageLabel;
          if (dueDate) list[idx].dueDate = dueDate;
          if (cust !== 'زبون') list[idx].customer = cust;
          if (phone) list[idx].phone = phone;
          changed = true;
        }
      } else {
        list.unshift({
          id: 'TRK-' + code,
          code,
          customer: cust,
          phone,
          dueDate,
          stage: stageLabel,
          notes,
          updatedAt: new Date().toLocaleDateString('en-CA')
        });
        changed = true;
      }
    });

    if (changed) saveJson(ORDERS_TRACK_KEY, list);
  }

  setInterval(syncAllOrdersToTracker, 1200);
  setTimeout(syncAllOrdersToTracker, 500);
})();
