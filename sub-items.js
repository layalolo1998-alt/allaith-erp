/* === نظام القطع الفرعية المتكامل (مزامنة سحابية + سحب المحولين قبل + خصم مواد وتفصيل تكلفة داخل كل قسم) === */
(function () {
  'use strict';

  const SUB_ITEMS_KEY = 'laith_sub_items_v1';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ADMIN_WA_NUMBER = '963936501473';
  const DEPARTMENTS = ['قسم التنجيد', 'نجارة الطقومة', 'نجارة غرف ونجارة عامة', 'دهان / بخ'];

  // ربط اسم القسم بمفتاح الشاشة في التطبيق
  const DEPT_TO_WS = {
    'قسم التنجيد': 'upholstery',
    'نجارة الطقومة': 'sofa_carpentry',
    'نجارة غرف ونجارة عامة': 'room_carpentry',
    'دهان / بخ': 'inv_ready'
  };

  function getCore() { return window.LAITH_CORE || null; }
  function getDb() {
    const core = getCore();
    if (core && typeof core.getDb === 'function') return core.getDb();
    return window.db || null;
  }

  function syncCloudNow() {
    const core = getCore();
    if (core && typeof core.saveDb === 'function') core.saveDb();
    else if (typeof window.saveDb === 'function') window.saveDb();
    if (typeof window.pushCloudNow === 'function') {
      setTimeout(() => { try { window.pushCloudNow(); } catch (_) {} }, 150);
    }
  }

  function toast(msg) {
    const core = getCore();
    if (core && typeof core.showToast === 'function') core.showToast(msg);
    else alert(msg);
  }

  // دمج القطع القديمة الموجودة محلياً مع السحابة تلقائياً حتى لا يضيع أي تحويل سابق
  function mergeAndMigrateLegacy(key, cloudArr, localArr) {
    const map = new Map();
    const cList = Array.isArray(cloudArr) ? cloudArr : [];
    const lList = Array.isArray(localArr) ? localArr : [];
    cList.forEach(item => {
      if (item && (item.id || item.code || item.subCode)) {
        map.set(item.id || item.subCode || item.code, item);
      }
    });
    let addedFromLocal = false;
    lList.forEach(item => {
      const k = item && (item.id || item.subCode || item.code);
      if (k && !map.has(k)) {
        map.set(k, item);
        addedFromLocal = true;
      }
    });
    return { merged: Array.from(map.values()), addedFromLocal };
  }

  function loadLocalOnly(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function loadJson(k, fb) {
    const db = getDb();
    const localArr = loadLocalOnly(k, []);
    if (db) {
      if (k === SUB_ITEMS_KEY) {
        if (!Array.isArray(db.subItems)) db.subItems = [];
        const { merged, addedFromLocal } = mergeAndMigrateLegacy(k, db.subItems, localArr);
        if (addedFromLocal) {
          db.subItems = merged;
          try { localStorage.setItem(k, JSON.stringify(merged)); } catch (_) {}
          syncCloudNow();
        }
        return merged;
      }
      if (k === ORDERS_TRACK_KEY) {
        if (!Array.isArray(db.deliveryTracker)) db.deliveryTracker = [];
        const { merged, addedFromLocal } = mergeAndMigrateLegacy(k, db.deliveryTracker, localArr);
        if (addedFromLocal) {
          db.deliveryTracker = merged;
          try { localStorage.setItem(k, JSON.stringify(merged)); } catch (_) {}
          syncCloudNow();
        }
        return merged;
      }
    }
    return Array.isArray(localArr) ? localArr : fb;
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
    const db = getDb();
    if (db) {
      if (k === SUB_ITEMS_KEY) { db.subItems = v; syncCloudNow(); }
      else if (k === ORDERS_TRACK_KEY) { db.deliveryTracker = v; syncCloudNow(); }
    }
  }

  function isAdmin() {
    const session = window.LAITH_CORE && window.LAITH_CORE.getSession ? window.LAITH_CORE.getSession() : null;
    if (session) return session.type === 'admin';
    const badge = document.getElementById('sessionUserBadge');
    return !!(badge && (badge.textContent || '').includes('👑'));
  }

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
    const db = getDb();
    if (db && Array.isArray(db.orders)) {
      const ord = db.orders.find(o => o.id && o.id.toUpperCase() === parentCode.toUpperCase());
      if (ord && ord.customerName) return ord.customerName;
    }
    return 'زبون';
  }

  function isAllowedInWorkshopLocal(mat, wsKey) {
    if (!mat) return false;
    const cat = String(mat.category || '').trim();
    const txt = `${mat.name || ''} ${mat.unit || ''} ${cat}`.toLowerCase();
    if (wsKey === 'sofa_carpentry') {
      return cat === 'wood' || cat === 'general' || txt.includes('سويد') || txt.includes('شوح') || txt.includes('زان') || txt.includes('خشب');
    }
    if (wsKey === 'room_carpentry') {
      return cat === 'board' || cat === 'wood' || cat === 'hardware' || cat === 'general' || txt.includes('لامايكا') || txt.includes('لاتيه') || txt.includes('mdf') || txt.includes('سويد');
    }
    if (wsKey === 'upholstery') {
      return cat === 'upholstery' || cat === 'general' || txt.includes('إسفنج') || txt.includes('اسفنج') || txt.includes('قماش') || txt.includes('داكرون') || txt.includes('سوفت') || txt.includes('سوبر');
    }
    return true;
  }

  function fmtCost(val) {
    const db = getDb();
    const num = Number(val || 0);
    if (db && db.admin && db.admin.currency === 'SYP') {
      const rate = Math.max(1, Number(db.admin.fxRate || 15000));
      return Math.round(num * rate).toLocaleString('en-US') + ' ل.س';
    }
    return '$' + (Number.isInteger(num) ? num.toLocaleString('en-US') : num.toFixed(2));
  }

  function calcItemMaterialsCost(item) {
    return Number((item.materials || []).reduce((sum, m) => sum + Number(m.cost || 0), 0).toFixed(2));
  }

  function calcItemTotal(item) {
    const labor = Number(item.labor || 0);
    const mats = calcItemMaterialsCost(item);
    return Number((labor + mats).toFixed(2));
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
    });

    const validSubCodes = new Set(subs.map(s => s.subCode));
    const beforeLen = orders.length;
    orders = orders.filter(o => !o.id?.startsWith('SUB-') || validSubCodes.has(o.code));
    if (orders.length !== beforeLen) changed = true;

    if (changed) saveJson(ORDERS_TRACK_KEY, orders);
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

  // ===== عرض القطع الفرعية المحوّلة مباشرةً داخل كل قسم (مع خصم المواد وتفصيل التكلفة مثل باقي الطلبات) =====
  function renderDeptIncomingSubItems() {
    const wsView = document.getElementById('workspaceView');
    if (!wsView || wsView.classList.contains('hidden')) {
      const oldBox = document.getElementById('laithDeptIncomingSubsBox');
      if (oldBox) oldBox.remove();
      return;
    }

    const core = getCore();
    const wsKey = core && typeof core.getActiveWorkspace === 'function'
      ? core.getActiveWorkspace()
      : '';

    const allSubs = loadJson(SUB_ITEMS_KEY, []);
    const myDeptSubs = allSubs.filter(s => DEPT_TO_WS[s.dept] === wsKey);

    let box = document.getElementById('laithDeptIncomingSubsBox');
    if (!myDeptSubs.length) {
      if (box) box.remove();
      return;
    }

    if (!box) {
      box = document.createElement('div');
      box.id = 'laithDeptIncomingSubsBox';
      box.className = 'panel panel-gold stack-sm';
      box.style.cssText = 'padding:14px;margin-bottom:14px;border:1.5px solid #38bdf8;background:#0b1220;';
      const ordersGrid = document.getElementById('workspaceOrdersGrid');
      if (ordersGrid && ordersGrid.parentElement) {
        ordersGrid.parentElement.insertBefore(box, ordersGrid);
      } else {
        wsView.appendChild(box);
      }
    }

    const db = getDb();
    const admin = isAdmin();
    const invList = (db && Array.isArray(db.inventory)) ? db.inventory : [];
    const allowedMats = invList.filter(m => isAllowedInWorkshopLocal(m, wsKey));
    const matOptions = allowedMats.map(m => `<option value="${m.id}">${m.name} (${m.qty} ${m.unit})</option>`).join('');

    const pendingCount = myDeptSubs.filter(s => s.status !== 'done').length;
    box.innerHTML = `
      <div class="flex-between">
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:900;color:#7dd3fc;">🧩 قطع فرعية محوّلة لهذا القسم</h3>
          <p class="xs muted" style="margin:2px 0 0;">مرتبطة بغرف/طلبيات أم • مع خصم المواد وحساب التكلفة مثل باقي القطع</p>
        </div>
        <span class="badge ${pendingCount > 0 ? 'badge-gold' : 'badge-emerald'}">${myDeptSubs.length} قطعة (${pendingCount} قيد التنفيذ)</span>
      </div>
      <div class="grid-3" style="margin-top:8px;">
        ${myDeptSubs.map(item => {
          const done = item.status === 'done';
          const custName = item.customerName && item.customerName !== 'زبون'
            ? item.customerName
            : getCustomerNameForParent(item.parentCode);
          const mats = Array.isArray(item.materials) ? item.materials : [];
          const matsCost = calcItemMaterialsCost(item);
          const totalCost = calcItemTotal(item);

          const consumedHtml = mats.length === 0
            ? `<div class="xs muted">لم تُخصم مواد بعد</div>`
            : `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;">
                ${mats.map((m, idx) => `
                  <span class="badge badge-gold">
                    <span>${m.name}: ${m.qty} ${m.unit || ''}</span>
                    ${admin ? `<button type="button" data-dept-sub-undo-mat="${item.id}" data-midx="${idx}" style="background:none;border:none;color:#fda4af;font-weight:900;cursor:pointer;padding:0 2px;">✕</button>` : ''}
                  </span>
                `).join('')}
              </div>`;

          const costHtml = admin ? `
            <div style="margin-top:6px;padding:8px 10px;border-radius:10px;background:#080b11;border:1px solid rgba(251,191,36,0.35);font-size:11px;display:flex;flex-direction:column;gap:4px;">
              <div style="display:flex;justify-content:space-between;"><span>🧱 تكلفة المواد:</span><strong>${fmtCost(matsCost)}</strong></div>
              <div style="display:flex;justify-content:space-between;"><span>💵 أجرة الفني:</span><strong>${fmtCost(item.labor || 0)}</strong></div>
              <div style="display:flex;justify-content:space-between;padding-top:4px;border-top:1px solid #1e293b;color:#fda4af;">
                <strong>الإجمالي:</strong><strong>${fmtCost(totalCost)}</strong>
              </div>
            </div>
          ` : '';

          return `
            <div style="padding:12px;border-radius:12px;background:#020617;border:1.5px solid ${done ? '#10b981' : '#f59e0b'};display:flex;flex-direction:column;gap:6px;">
              <div class="flex-between">
                <strong style="color:#fbbf24;font-size:13px;">${item.subCode}</strong>
                ${daysBadgeHtml(item.dueDate, done)}
              </div>
              <div class="xs">👤 الزبون: <strong>${custName}</strong></div>
              <div class="xs">🧩 القطعة: <strong>${item.partName}</strong> • غرفة الأم: <strong style="color:#7dd3fc;">${item.parentCode}</strong></div>
              ${item.dueDate ? `<div class="xs muted">📅 التسليم: ${item.dueDate}</div>` : ''}
              ${item.notes ? `<div class="xs" style="color:#e2e8f0;background:#0f172a;padding:6px 8px;border-radius:8px;">📝 ${item.notes}</div>` : ''}

              ${costHtml}

              <div style="margin-top:4px;padding:8px;border-radius:10px;background:#080b11;border:1px solid rgba(245,158,11,0.28);">
                <div class="xs bold" style="color:var(--gold-300);margin-bottom:6px;">خصم مواد من المستودع:</div>
                <div style="display:flex;gap:5px;">
                  <select id="subMatSel-${item.id}" class="sel" style="padding:5px 7px;font-size:11px;">${matOptions}</select>
                  <input id="subMatQty-${item.id}" type="number" min="0.5" step="any" placeholder="العدد" class="inp ltr" style="width:68px;padding:5px;font-size:11px;text-align:center;" />
                  <button type="button" data-dept-sub-consume="${item.id}" class="btn btn-xs btn-gold">خصم</button>
                </div>
                ${consumedHtml}
              </div>

              <div style="display:flex;gap:6px;margin-top:4px;">
                <button type="button" data-dept-sub-toggle="${item.id}" class="btn btn-xs ${done ? 'btn-gold' : 'btn-emerald'}" style="flex:1;">
                  ${done ? '↩️ إعادة لقيد التنفيذ' : '✅ جاهز / تم الإنجاز'}
                </button>
                <button type="button" data-dept-sub-open="${item.id}" class="btn btn-xs btn-sky">👁️ تفاصيل</button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    // ربط زر خصم المواد من المستودع للقطعة الفرعية
    box.querySelectorAll('[data-dept-sub-consume]').forEach(btn => {
      btn.onclick = () => {
        const subId = btn.dataset.deptSubConsume;
        const dbNow = getDb();
        if (!dbNow || !Array.isArray(dbNow.inventory)) return;
        const selEl = document.getElementById(`subMatSel-${subId}`);
        const qtyEl = document.getElementById(`subMatQty-${subId}`);
        const qty = Number((qtyEl && qtyEl.value) || 0);
        const mat = dbNow.inventory.find(m => m.id === (selEl && selEl.value));
        if (!mat || qty <= 0) {
          toast('اختر المادة وأدخل الكمية أولاً');
          return;
        }
        const unitPrice = Number(mat.unitPrice || 0);
        const cost = Number((qty * unitPrice).toFixed(2));
        const fresh = loadJson(SUB_ITEMS_KEY, []);
        const idx = fresh.findIndex(x => x.id === subId);
        if (idx < 0) return;
        if (!Array.isArray(fresh[idx].materials)) fresh[idx].materials = [];
        const ex = fresh[idx].materials.find(c => c.matId === mat.id);
        if (ex) {
          ex.qty = Number((Number(ex.qty) + qty).toFixed(2));
          ex.cost = Number((ex.qty * unitPrice).toFixed(2));
        } else {
          fresh[idx].materials.push({
            matId: mat.id,
            name: mat.name,
            unit: mat.unit,
            qty,
            unitPrice,
            cost
          });
        }
        mat.qty = Math.max(0, Number((Number(mat.qty || 0) - qty).toFixed(2)));
        saveJson(SUB_ITEMS_KEY, fresh);
        syncCloudNow();
        toast(`✓ تم خصم ${qty} ${mat.unit} من المستودع وتسجيلها على القطعة`);
        renderDeptIncomingSubItems();
        renderSubBarsOnCards();
      };
    });

    // ربط زر التراجع عن خصم مادة (للإدارة فقط)
    box.querySelectorAll('[data-dept-sub-undo-mat]').forEach(btn => {
      btn.onclick = () => {
        if (!isAdmin()) return;
        if (!confirm('تأكيد التراجع عن خصم هذه المادة وإرجاعها للمستودع؟')) return;
        const subId = btn.dataset.deptSubUndoMat;
        const mIdx = Number(btn.dataset.midx);
        const dbNow = getDb();
        const fresh = loadJson(SUB_ITEMS_KEY, []);
        const idx = fresh.findIndex(x => x.id === subId);
        if (idx >= 0 && Array.isArray(fresh[idx].materials) && fresh[idx].materials[mIdx]) {
          const rem = fresh[idx].materials.splice(mIdx, 1)[0];
          if (dbNow && Array.isArray(dbNow.inventory)) {
            const mat = dbNow.inventory.find(m => m.id === rem.matId || m.name === rem.name);
            if (mat) mat.qty = Number((Number(mat.qty || 0) + Number(rem.qty || 0)).toFixed(2));
          }
          saveJson(SUB_ITEMS_KEY, fresh);
          syncCloudNow();
          renderDeptIncomingSubItems();
          renderSubBarsOnCards();
        }
      };
    });

    box.querySelectorAll('[data-dept-sub-toggle]').forEach(btn => {
      btn.onclick = () => {
        const fresh = loadJson(SUB_ITEMS_KEY, []);
        const idx = fresh.findIndex(x => x.id === btn.dataset.deptSubToggle);
        if (idx >= 0) {
          fresh[idx].status = fresh[idx].status === 'done' ? 'pending' : 'done';
          saveJson(SUB_ITEMS_KEY, fresh);
          syncSubItemsToAdminTable();
          renderDeptIncomingSubItems();
          renderSubBarsOnCards();
        }
      };
    });

    box.querySelectorAll('[data-dept-sub-open]').forEach(btn => {
      btn.onclick = () => openSubDetailModal(btn.dataset.deptSubOpen, () => {
        renderDeptIncomingSubItems();
        renderSubBarsOnCards();
      });
    });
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
        }
      } else {
        const subCode = `${parentCode}-${name.replace(/\s+/g, '')}`;
        list.unshift({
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
        });
      }

      saveJson(SUB_ITEMS_KEY, list);
      syncSubItemsToAdminTable();
      ov.remove();
      if (onDone) onDone();
      renderSubBarsOnCards();
      renderDeptIncomingSubItems();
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
    const matsCost = calcItemMaterialsCost(item);
    const totalCost = calcItemTotal(item);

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
            <span>🧱 المواد: <strong>${fmtCost(matsCost)}</strong></span>
            <span>💵 الأجرة: <strong>${fmtCost(item.labor || 0)}</strong></span>
            <span>🧮 الإجمالي: <strong>${fmtCost(totalCost)}</strong></span>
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
        syncSubItemsToAdminTable();
        openSubDetailModal(item.id, onRefresh);
        renderDeptIncomingSubItems();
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
        syncSubItemsToAdminTable();
        ov.remove();
        renderDeptIncomingSubItems();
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
        ${admin && mySubs.length ? `<div style="font-size:11px;color:#fde68a;">🧮 إجمالي تكلفة القطع المحوّلة (${parentCode}): <strong>${fmtCost(totalSubCost)}</strong></div>` : ''}
      `;

      const openBtn = subBar.querySelector('.ls-open-btn');
      if (openBtn) openBtn.onclick = () => openSubBoardModal(parentCode);

      const addBtn = subBar.querySelector('.ls-add-btn');
      if (addBtn) addBtn.onclick = () => openCreateOrEditSubModal(parentCode, null, renderSubBarsOnCards);
    });
  }

  function tick() {
    hideAdminButtonsForWorkers();
    syncSubItemsToAdminTable();
    ensureToolbarButton();
    renderSubBarsOnCards();
    renderDeptIncomingSubItems();
  }

  setInterval(tick, 1500);
  setTimeout(tick, 400);
})();
