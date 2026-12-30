/* === نظام القطع الفرعية المتكامل — مرتبط مباشرة بـ db.orders و saveDb() في index.html === */
(function () {
  'use strict';

  const SUB_ITEMS_KEY = 'laith_sub_items_v1';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ADMIN_WA_NUMBER = '963936501473';
  const DEPARTMENTS = ['قسم التنجيد', 'نجارة الطقومة', 'نجارة غرف ونجارة عامة', 'دهان / بخ'];

  const DEPT_STAGE_MAP = {
    'قسم التنجيد': 'upholstery',
    'نجارة الطقومة': 'sofa_carpentry',
    'نجارة غرف ونجارة عامة': 'room_carpentry',
    'دهان / بخ': 'painting'
  };

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  /* === التحقق الدقيق من حساب المدير العام (من الجلسة الحقيقية فقط) === */
  function isAdmin() {
    const session = window.LAITH_CORE && window.LAITH_CORE.getSession ? window.LAITH_CORE.getSession() : null;
    if (session) return session.type === 'admin';
    const badge = document.getElementById('sessionUserBadge');
    return !!(badge && (badge.textContent || '').includes('👑'));
  }

  /* === إخفاء أزرار الإدارة والقطع المحوّلة فوراً عن العمال === */
  function hideAdminButtonsForWorkers() {
    const admin = isAdmin();
    document.querySelectorAll('button').forEach(b => {
      const t = (b.textContent || '').trim();
      if (t.includes('أدوات الإدارة') || t.includes('القطع المحوّلة')) {
        b.style.display = admin ? '' : 'none';
      }
    });
  }

  function getParentCode(card) {
    const txt = (card.textContent || '');
    const mSeq = txt.match(/\b(L\d+)\b/i);
    if (mSeq) return mSeq[1].toUpperCase();
    const mOrd = txt.match(/ORD-\d+#?/i);
    if (mOrd) return mOrd[0].toUpperCase();
    return '';
  }

  function getCustomerNameForParent(parentCode) {
    if (!parentCode) return 'زبون';
    const orders = loadJson(ORDERS_TRACK_KEY, []);
    const found = orders.find(o => o.code && o.code.toUpperCase() === parentCode.toUpperCase());
    if (found && found.customer && found.customer !== 'زبون' && !found.customer.includes('#')) {
      return found.customer;
    }
    return 'زبون';
  }

  function pushToNativeDbOrder(subItem) {
    try {
      if (typeof window.db === 'undefined' || !window.db || !Array.isArray(window.db.orders)) {
        return false;
      }

      const stage = DEPT_STAGE_MAP[subItem.dept] || 'upholstery';
      const custName = subItem.customerName && subItem.customerName !== 'زبون'
        ? subItem.customerName
        : getCustomerNameForParent(subItem.parentCode);

      const existingIdx = window.db.orders.findIndex(o => o.id === subItem.subCode);

      const orderObj = {
        id: subItem.subCode,
        destinationType: 'customer',
        customerName: `${custName} — ${subItem.partName}`,
        phone: '',
        area: subItem.parentCode,
        category: subItem.partName,
        model: subItem.partName,
        stage: subItem.status === 'done' ? 'ready' : stage,
        progress: subItem.status === 'done' ? 100 : 0,
        notes: subItem.notes || `قطعة محوّلة من الطلبية الأم ${subItem.parentCode}`,
        dueDate: subItem.dueDate || '',
        laborCost: Number(subItem.labor || 0),
        woodCost: 0,
        boardCost: 0,
        spongeCost: 0,
        otherCost: 0,
        materials: [],
        media: [],
        isSubItem: true,
        parentCode: subItem.parentCode,
        createdAt: new Date().toISOString()
      };

      if (existingIdx >= 0) {
        window.db.orders[existingIdx].stage = orderObj.stage;
        window.db.orders[existingIdx].customerName = orderObj.customerName;
        window.db.orders[existingIdx].notes = orderObj.notes;
        window.db.orders[existingIdx].dueDate = orderObj.dueDate;
        window.db.orders[existingIdx].laborCost = orderObj.laborCost;
      } else {
        window.db.orders.unshift(orderObj);
      }

      if (typeof window.saveDb === 'function') window.saveDb();
      if (typeof window.render === 'function') window.render();
      return true;
    } catch (e) {
      return false;
    }
  }

  function removeFromNativeDbOrder(subCode) {
    try {
      if (typeof window.db === 'undefined' || !window.db || !Array.isArray(window.db.orders)) return;
      const before = window.db.orders.length;
      window.db.orders = window.db.orders.filter(o => o.id !== subCode);
      if (window.db.orders.length !== before) {
        if (typeof window.saveDb === 'function') window.saveDb();
        if (typeof window.render === 'function') window.render();
      }
    } catch (_) {}
  }

  function syncSubItemsToAdminTable() {
    const subs = loadJson(SUB_ITEMS_KEY, []);
    let orders = loadJson(ORDERS_TRACK_KEY, []);
    let changed = false;

    subs.forEach(sub => {
      const custName = sub.customerName && sub.customerName !== 'زبون'
        ? sub.customerName
        : getCustomerNameForParent(sub.parentCode);
      if (custName !== 'زبون' && sub.customerName !== custName) sub.customerName = custName;

      const displayCustomer = `${custName} — ${sub.partName}`;
      const stageText = sub.status === 'done' ? `✅ جاهزة (${sub.dept})` : `🟡 ${sub.dept}`;
      const idx = orders.findIndex(o => o.code === sub.subCode);

      if (idx >= 0) {
        if (orders[idx].stage !== stageText || orders[idx].dueDate !== sub.dueDate || orders[idx].customer !== displayCustomer) {
          orders[idx].stage = stageText;
          orders[idx].dueDate = sub.dueDate || orders[idx].dueDate;
          orders[idx].customer = displayCustomer;
          changed = true;
        }
      } else {
        orders.unshift({
          id: sub.id,
          code: sub.subCode,
          customer: displayCustomer,
          phone: '',
          dueDate: sub.dueDate || '',
          stage: stageText,
          notes: sub.notes || '',
          updatedAt: new Date().toLocaleDateString('en-CA')
        });
        changed = true;
      }

      pushToNativeDbOrder(sub);
    });

    const validSubCodes = new Set(subs.map(s => s.subCode));
    const beforeLen = orders.length;
    orders = orders.filter(o => !o.id?.startsWith('SUB-') || validSubCodes.has(o.code));
    if (orders.length !== beforeLen) changed = true;

    if (changed) saveJson(ORDERS_TRACK_KEY, orders);
  }

  function calcItemTotal(item) {
    const labor = Number(item.labor || 0);
    const mats = (item.materials || []).reduce((sum, m) => sum + Number(m.cost || 0), 0);
    return labor + mats;
  }

  function daysBadgeHtml(dueDate, isDone) {
    if (isDone) {
      return `<span style="padding:3px 9px;border-radius:999px;background:#052e16;border:1px solid #10b981;color:#34d399;font-size:11px;font-weight:bold;white-space:nowrap;">✓ جاهزة</span>`;
    }
    if (!dueDate) {
      return `<span style="padding:3px 9px;border-radius:999px;background:#1e293b;border:1px solid #475569;color:#cbd5e1;font-size:11px;white-space:nowrap;">غير محدد</span>`;
    }
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(dueDate + 'T00:00:00');
    const diff = Math.round((target - now) / (1000 * 60 * 60 * 24));
    if (diff < 0) return `<span style="padding:3px 9px;border-radius:999px;background:#450a0a;border:1px solid #ef4444;color:#fca5a5;font-size:11px;font-weight:bold;white-space:nowrap;">متأخر ${Math.abs(diff)} يوم</span>`;
    if (diff === 0) return `<span style="padding:3px 9px;border-radius:999px;background:#450a0a;border:1px solid #ef4444;color:#fca5a5;font-size:11px;font-weight:bold;white-space:nowrap;">التسليم اليوم</span>`;
    if (diff <= 4) return `<span style="padding:3px 9px;border-radius:999px;background:#422006;border:1px solid #f59e0b;color:#fde68a;font-size:11px;font-weight:bold;white-space:nowrap;">⚠️ باقي ${diff} يوم</span>`;
    return `<span style="padding:3px 9px;border-radius:999px;background:#052e16;border:1px solid #10b981;color:#34d399;font-size:11px;font-weight:bold;white-space:nowrap;">✓ باقي ${diff} يوم</span>`;
  }

  function openCreateOrEditSubModal(parentCode, existingItem, onDone) {
    const old = document.getElementById('laithSubCreateModal');
    if (old) old.remove();

    const isEdit = Boolean(existingItem);
    const custName = isEdit
      ? (existingItem.customerName || getCustomerNameForParent(existingItem.parentCode))
      : getCustomerNameForParent(parentCode);

    const ov = document.createElement('div');
    ov.id = 'laithSubCreateModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.92);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;';
    ov.innerHTML = `
      <div style="width:100%;max-width:440px;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:15px;">
            ${isEdit ? `✏️ تعديل القطعة — ${existingItem.subCode}` : `➕ تحويل قطعة فرعية — غرفة ${parentCode}`}
          </h3>
          <button id="lscClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>
        <div style="font-size:12px;color:#7dd3fc;margin-bottom:8px;padding:6px 8px;background:#020617;border-radius:8px;border:1px solid #1e293b;">
          👤 الزبون: <strong>${custName}</strong> • كود الغرفة الأم: <strong>${isEdit ? existingItem.parentCode : parentCode}</strong>
        </div>
        <div style="display:flex;flex-direction:column;gap:9px;font-size:12px;">
          <label style="color:#cbd5e1;">اسم القطعة (إجباري) *:
            <input id="lscName" type="text" value="${isEdit ? existingItem.partName : ''}" placeholder="مثلاً: تخت، سجلونة، تابورية..." style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;" />
          </label>
          <label style="color:#cbd5e1;">لوين التحويل؟
            <select id="lscDept" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;font-family:inherit;">
              ${DEPARTMENTS.map(d => `<option value="${d}" ${(isEdit && existingItem.dept === d) ? 'selected' : ''}>${d}</option>`).join('')}
            </select>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <label style="color:#fde68a;">الأجرة (للإدارة فقط):
              <input id="lscLabor" type="number" min="0" value="${isEdit ? (existingItem.labor || 0) : ''}" placeholder="0" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </label>
            <label style="color:#cbd5e1;">موعد التسليم:
              <input id="lscDue" type="date" value="${isEdit ? (existingItem.dueDate || '') : ''}" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </label>
          </div>
          <label style="color:#cbd5e1;">المواصفات / ملاحظات للفني:
            <textarea id="lscNotes" rows="3" placeholder="لون القماش، نوع الإسفنج، المقاس..." style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;">${isEdit ? (existingItem.notes || '') : ''}</textarea>
          </label>
          <button id="lscSave" type="button" style="margin-top:4px;padding:10px;border-radius:10px;border:none;background:#10b981;color:#020617;font-weight:bold;cursor:pointer;">
            ${isEdit ? '💾 حفظ التعديلات' : '🚀 إنشاء وتحويل القطعة للقسم'}
          </button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('lscClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });

    document.getElementById('lscSave').onclick = () => {
      const name = (document.getElementById('lscName').value || '').trim();
      if (!name) return alert('لازم تكتب اسم القطعة أولاً.');
      const list = loadJson(SUB_ITEMS_KEY, []);
      let savedObj = null;

      if (isEdit) {
        const idx = list.findIndex(x => x.id === existingItem.id);
        if (idx >= 0) {
          list[idx].partName = name;
          list[idx].subCode = `${list[idx].parentCode}-${name.replace(/\s+/g, '')}`;
          list[idx].dept = document.getElementById('lscDept').value;
          list[idx].labor = Number(document.getElementById('lscLabor').value || 0);
          list[idx].dueDate = document.getElementById('lscDue').value || '';
          list[idx].notes = (document.getElementById('lscNotes').value || '').trim();
          list[idx].customerName = custName;
          savedObj = list[idx];
        }
      } else {
        const subCode = `${parentCode}-${name.replace(/\s+/g, '')}`;
        savedObj = {
          id: 'SUB-' + Date.now(),
          parentCode,
          subCode,
          partName: name,
          customerName: custName,
          dept: document.getElementById('lscDept').value,
          labor: Number(document.getElementById('lscLabor').value || 0),
          dueDate: document.getElementById('lscDue').value || '',
          notes: (document.getElementById('lscNotes').value || '').trim(),
          status: 'pending',
          materials: [],
          createdAt: new Date().toLocaleDateString('en-CA')
        };
        list.unshift(savedObj);
      }

      saveJson(SUB_ITEMS_KEY, list);
      if (savedObj) pushToNativeDbOrder(savedObj);
      syncSubItemsToAdminTable();
      ov.remove();
      if (onDone) onDone();
      renderSubBarsOnCards();
    };
  }

  function openSubDetailModal(itemId, onRefresh) {
    const old = document.getElementById('laithSubDetailModal');
    if (old) old.remove();

    const item = loadJson(SUB_ITEMS_KEY, []).find(x => x.id === itemId);
    if (!item) return;

    const admin = isAdmin();
    const done = item.status === 'done';
    const custName = item.customerName && item.customerName !== 'زبون'
      ? item.customerName
      : getCustomerNameForParent(item.parentCode);

    const ov = document.createElement('div');
    ov.id = 'laithSubDetailModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.92);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;';

    ov.innerHTML = `
      <div style="width:100%;max-width:520px;max-height:90vh;overflow:auto;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:15px;">تفاصيل القطعة — ${item.subCode}</h3>
          <button id="lsdClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;background:#020617;padding:10px;border-radius:10px;border:1px solid #1e293b;margin-bottom:10px;">
          <div>👤 الزبون: <strong>${custName}</strong></div>
          <div>🏠 غرفة الأم: <strong style="color:#fde68a;">${item.parentCode}</strong></div>
          <div>🧩 القطعة: <strong>${item.partName}</strong></div>
          <div>🏭 القسم: <strong style="color:#7dd3fc;">${item.dept}</strong></div>
          <div>📅 التسليم: <strong>${item.dueDate || 'غير محدد'}</strong></div>
          <div>${daysBadgeHtml(item.dueDate, done)}</div>
        </div>

        ${item.notes ? `<div style="background:#020617;padding:8px 10px;border-radius:8px;border:1px solid #1e293b;font-size:12px;margin-bottom:10px;">📝 ${item.notes}</div>` : ''}

        ${admin ? `
          <div style="display:flex;gap:14px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;background:#1e1b0b;border:1px dashed #f59e0b;color:#fde68a;font-size:12px;margin-bottom:10px;">
            <span>💵 الأجرة: <strong>${item.labor || 0}</strong></span>
            <span>🧮 إجمالي القطعة: <strong>${calcItemTotal(item)}</strong></span>
          </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;border-top:1px solid #1e293b;padding-top:10px;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="lm-toggle" style="padding:7px 12px;border-radius:8px;border:none;background:${done ? '#f59e0b' : '#22c55e'};color:#020617;font-weight:bold;font-size:12px;cursor:pointer;">
              ${done ? 'إعادة لقيد التنفيذ' : '✅ جاهز / تم الإنجاز'}
            </button>
            <button type="button" class="lm-wa" style="padding:7px 12px;border-radius:8px;border:1px solid #22c55e;background:#052e16;color:#4ade80;font-weight:bold;font-size:12px;cursor:pointer;">واتساب</button>
          </div>
          ${admin ? `
            <div style="display:flex;gap:6px;">
              <button type="button" class="lm-edit-sub" style="padding:7px 11px;border-radius:8px;border:1px solid #38bdf8;background:#082f49;color:#7dd3fc;font-size:12px;font-weight:bold;cursor:pointer;">✏️ تعديل</button>
              <button type="button" class="lm-del-sub" style="padding:7px 11px;border-radius:8px;border:1px solid #ef4444;background:#450a0a;color:#fca5a5;font-size:12px;font-weight:bold;cursor:pointer;">🗑️ حذف</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
    document.body.appendChild(ov);
    document.getElementById('lsdClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });

    ov.querySelector('.lm-toggle').onclick = () => {
      const fresh = loadJson(SUB_ITEMS_KEY, []);
      const idx = fresh.findIndex(x => x.id === item.id);
      if (idx >= 0) {
        fresh[idx].status = fresh[idx].status === 'done' ? 'pending' : 'done';
        saveJson(SUB_ITEMS_KEY, fresh);
        pushToNativeDbOrder(fresh[idx]);
        syncSubItemsToAdminTable();
        openSubDetailModal(item.id, onRefresh);
        if (onRefresh) onRefresh();
      }
    };

    ov.querySelector('.lm-wa').onclick = () => {
      const msg = `🔔 تحديث قطعة فرعية: *${item.subCode}*\n• الزبون: ${custName}\n• القسم: ${item.dept}\n• الحالة: ${item.status === 'done' ? 'جاهزة ✅' : 'قيد التنفيذ ⏳'}`;
      window.open(`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank');
    };

    if (admin) {
      ov.querySelector('.lm-edit-sub').onclick = () => {
        ov.remove();
        openCreateOrEditSubModal(item.parentCode, item, onRefresh);
      };
      ov.querySelector('.lm-del-sub').onclick = () => {
        if (!confirm(`حذف القطعة الفرعية (${item.subCode}) بالكامل من الورشة؟`)) return;
        const fresh = loadJson(SUB_ITEMS_KEY, []).filter(x => x.id !== item.id);
        saveJson(SUB_ITEMS_KEY, fresh);
        removeFromNativeDbOrder(item.subCode);
        syncSubItemsToAdminTable();
        ov.remove();
        if (onRefresh) onRefresh();
      };
    }
  }

  function openSubBoardModal(filterParent = '') {
    const old = document.getElementById('laithSubBoardModal');
    if (old) old.remove();

    const all = loadJson(SUB_ITEMS_KEY, []);
    const items = filterParent ? all.filter(i => i.parentCode === filterParent) : all;

    const ov = document.createElement('div');
    ov.id = 'laithSubBoardModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(2,6,23,0.92);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;';
    ov.innerHTML = `
      <div style="width:100%;max-width:780px;max-height:90vh;overflow:auto;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:14px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:15px;">📦 القطع المحوّلة بين الأقسام ${filterParent ? `— غرفة ${filterParent}` : ''}</h3>
          <button id="lsbClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>
        <div id="lsbTableHost"></div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('lsbClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });

    const host = ov.querySelector('#lsbTableHost');
    if (!items.length) {
      host.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:20px;font-size:13px;">لا توجد قطع محوّلة حالياً.</div>`;
      return;
    }

    const rowsHtml = items.map(item => {
      const custName = item.customerName && item.customerName !== 'زبون' ? item.customerName : getCustomerNameForParent(item.parentCode);
      const done = item.status === 'done';
      return `
        <tr style="border-top:1px solid #1e293b;">
          <td style="padding:10px 8px;color:#fbbf24;font-weight:bold;white-space:nowrap;">${item.subCode}</td>
          <td style="padding:10px 8px;color:#f8fafc;white-space:nowrap;">${custName} — ${item.partName}</td>
          <td style="padding:10px 8px;color:#cbd5e1;white-space:nowrap;">${done ? '🟢' : '🟡'} ${item.dept}</td>
          <td style="padding:10px 8px;color:#e2e8f0;white-space:nowrap;">${item.dueDate || '—'}</td>
          <td style="padding:10px 8px;text-align:center;">${daysBadgeHtml(item.dueDate, done)}</td>
          <td style="padding:10px 8px;text-align:center;">
            <button type="button" class="lst-open-btn" data-id="${item.id}" style="padding:4px 12px;border-radius:999px;border:1px solid #f59e0b;background:#1e1b0b;color:#fbbf24;font-weight:bold;font-size:11px;cursor:pointer;white-space:nowrap;">👁️ فتح</button>
          </td>
        </tr>
      `;
    }).join('');

    host.innerHTML = `
      <div style="overflow-x:auto;border:1px solid #f59e0b;border-radius:12px;background:#020617;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right;">
          <thead>
            <tr style="background:#0b1220;color:#fde68a;">
              <th style="padding:9px 8px;">الطلبية</th>
              <th style="padding:9px 8px;">الزبون</th>
              <th style="padding:9px 8px;">المرحلة</th>
              <th style="padding:9px 8px;">موعد التسليم</th>
              <th style="padding:9px 8px;text-align:center;">الحالة</th>
              <th style="padding:9px 8px;text-align:center;">تفصيل</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    host.querySelectorAll('.lst-open-btn').forEach(btn => {
      btn.onclick = () => openSubDetailModal(btn.dataset.id, () => openSubBoardModal(filterParent));
    });
  }

  function ensureToolbarButton() {
    let btn = document.getElementById('laithSubTopBtn');
    if (!isAdmin()) {
      if (btn) btn.remove();
      return;
    }

    const subsCount = loadJson(SUB_ITEMS_KEY, []).length;
    if (btn) {
      btn.textContent = `📦 القطع المحوّلة${subsCount ? ` (${subsCount})` : ''}`;
      return;
    }

    const adminBtn = Array.from(document.querySelectorAll('button')).find(b =>
      (b.textContent || '').includes('أدوات الإدارة') || (b.textContent || '').includes('الصفحة الرئيسية')
    );
    if (!adminBtn || !adminBtn.parentElement) return;

    btn = document.createElement('button');
    btn.id = 'laithSubTopBtn';
    btn.type = 'button';
    btn.textContent = `📦 القطع المحوّلة${subsCount ? ` (${subsCount})` : ''}`;
    btn.style.cssText = 'padding:6px 11px;border-radius:10px;border:1px solid #38bdf8;background:#082f49;color:#7dd3fc;font-weight:bold;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;';
    btn.onclick = () => openSubBoardModal('');
    adminBtn.parentElement.insertBefore(btn, adminBtn);
  }

  function renderSubBarsOnCards() {
    const admin = isAdmin();
    const allSubs = loadJson(SUB_ITEMS_KEY, []);

    document.querySelectorAll('.laith-room-addon-box').forEach(roomBox => {
      const card = roomBox.parentElement;
      if (!card) return;
      const parentCode = getParentCode(card);
      if (!parentCode) return;

      const mySubs = allSubs.filter(s => s.parentCode === parentCode);
      const totalSubCost = mySubs.reduce((sum, s) => sum + calcItemTotal(s), 0);

      let subBar = roomBox.querySelector('.laith-sub-summary-bar');
      if (!subBar) {
        subBar = document.createElement('div');
        subBar.className = 'laith-sub-summary-bar';
        subBar.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px dashed #38bdf8;display:flex;flex-direction:column;gap:6px;';
        roomBox.appendChild(subBar);
      }

      const badgesHtml = mySubs.map(s => `
        <span style="padding:3px 7px;border-radius:6px;background:${s.status === 'done' ? '#052e16' : '#1e1b0b'};border:1px solid ${s.status === 'done' ? '#10b981' : '#f59e0b'};color:${s.status === 'done' ? '#34d399' : '#fde68a'};font-size:10px;font-weight:bold;">
          ${s.status === 'done' ? '🟢' : '🟡'} ${s.partName} ← ${s.dept}
        </span>
      `).join('');

      subBar.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
            ${badgesHtml || '<span style="color:#64748b;font-size:10px;">لا توجد قطع محوّلة لهذه الطلبية</span>'}
          </div>
          <div style="display:flex;gap:5px;">
            ${mySubs.length ? `<button type="button" class="ls-open-btn" style="padding:4px 8px;border-radius:6px;border:1px solid #38bdf8;background:#082f49;color:#7dd3fc;font-size:10px;font-weight:bold;cursor:pointer;">عرض (${mySubs.length})</button>` : ''}
            ${admin ? `<button type="button" class="ls-add-btn" style="padding:4px 8px;border-radius:6px;border:none;background:#f59e0b;color:#020617;font-size:10px;font-weight:bold;cursor:pointer;">➕ إرسال قطعة لقسم</button>` : ''}
          </div>
        </div>
        ${admin && mySubs.length ? `<div style="font-size:11px;color:#fde68a;">🧮 إجمالي تكلفة القطع المحوّلة (${parentCode}): <strong>${totalSubCost}</strong></div>` : ''}
      `;

      const openBtn = subBar.querySelector('.ls-open-btn');
      if (openBtn) openBtn.onclick = () => openSubBoardModal(parentCode);

      const addBtn = subBar.querySelector('.ls-add-btn');
      if (addBtn) addBtn.onclick = () => openCreateOrEditSubModal(parentCode, null, renderSubBarsOnCards);

      const deliverBtn = Array.from(card.querySelectorAll('button')).find(b => (b.textContent || '').includes('تم التسليم للعميل'));
      if (deliverBtn && !deliverBtn.dataset.laithSubGuard) {
        deliverBtn.dataset.laithSubGuard = '1';
        deliverBtn.addEventListener('click', function (e) {
          const pending = loadJson(SUB_ITEMS_KEY, []).filter(s => s.parentCode === parentCode && s.status !== 'done');
          if (pending.length > 0) {
            const names = pending.map(p => `${p.partName} (${p.dept})`).join('، ');
            if (!window.confirm(`⚠️ انتبه! في قطع من الطلبية (${parentCode}) لسا ما جهزت:\n${names}\n\nهل متأكد إنك بدك تسلّم الطلبية؟`)) {
              e.preventDefault();
              e.stopPropagation();
              e.stopImmediatePropagation();
            }
          }
        }, true);
      }
    });
  }

  setInterval(() => {
    hideAdminButtonsForWorkers();
    syncSubItemsToAdminTable();
    ensureToolbarButton();
    renderSubBarsOnCards();
  }, 500);
  setTimeout(() => {
    hideAdminButtonsForWorkers();
    syncSubItemsToAdminTable();
    ensureToolbarButton();
    renderSubBarsOnCards();
  }, 300);
})();
/* === إخفاء رقم هاتف الزبون عن العمال فقط (إبقاء الاسم ظاهراً) === */
(function () {
  'use strict';

  function isAdminNow() {
    const session = window.LAITH_CORE && window.LAITH_CORE.getSession ? window.LAITH_CORE.getSession() : null;
    if (session) return session.type === 'admin';
    const badge = document.getElementById('sessionUserBadge');
    return !!(badge && (badge.textContent || '').includes('👑'));
  }

  function maskCustomerPhonesForWorkers() {
    if (isAdminNow()) return; // الإدارة تشوف الرقم عادي

    document.querySelectorAll('article, .panel').forEach(card => {
      card.querySelectorAll('span.ltr, div.xs.muted').forEach(el => {
        const txt = (el.textContent || '').trim();
        if (/09\d{8}/.test(txt)) {
          if (el.tagName === 'SPAN' && el.classList.contains('ltr')) {
            el.style.display = 'none';
            // إزالة النقطة (•) التي قبل الرقم إن وجدت
            const prev = el.previousSibling;
            if (prev && prev.nodeType === 3 && prev.textContent.includes('•')) {
              prev.textContent = prev.textContent.replace('•', '').trim();
            }
          }
        }
      });
    });
  }

  setInterval(maskCustomerPhonesForWorkers, 400);
  setTimeout(maskCustomerPhonesForWorkers, 200);
})();
