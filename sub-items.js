/* === نظام القطع الفرعية — عرض جدولي مرتّب مثل جدول الإدارة + نافذة تفاصيل عند الضغط على "فتح" === */
(function () {
  'use strict';

  const SUB_ITEMS_KEY = 'laith_sub_items_v1';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ADMIN_WA_NUMBER = '963936501473';
  const DEPARTMENTS = ['قسم التنجيد', 'نجارة الطقومة', 'نجارة غرف ونجارة عامة', 'دهان / بخ'];

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  function isAdmin() {
    const allText = document.body.innerText || '';
    return allText.includes('أبو ليث') || allText.includes('العمال والصلاحيات') || allText.includes('الإدارة العامة') || allText.includes('أدوات الإدارة');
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

  /* === 1) نافذة إنشاء أو تعديل قطعة فرعية (للإدارة فقط) === */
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
      injectIntoActiveDepartment();
      renderSubBarsOnCards();
    };
  }

  /* === 2) نافذة التفاصيل الكاملة (تفتح عند الضغط على زر "فتح") === */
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

    const matsHtml = (item.materials || []).map((m, idx) => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;background:#020617;border-radius:7px;margin-top:4px;border:1px solid #1e293b;font-size:12px;">
        <span>• ${m.name} — الكمية: <strong>${m.qty}</strong> ${admin ? `<span style="color:#fde68a;margin-right:6px;">(التكلفة: ${m.cost || 0})</span>` : ''}</span>
        ${admin ? `
          <div style="display:flex;gap:4px;">
            <button type="button" class="lm-edit-mat" data-idx="${idx}" style="padding:2px 7px;border-radius:5px;border:1px solid #38bdf8;background:#082f49;color:#7dd3fc;font-size:11px;cursor:pointer;">تعديل</button>
            <button type="button" class="lm-del-mat" data-idx="${idx}" style="padding:2px 7px;border-radius:5px;border:1px solid #ef4444;background:#450a0a;color:#fca5a5;font-size:11px;cursor:pointer;">حذف</button>
          </div>
        ` : ''}
      </div>
    `).join('');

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

        <div style="margin-bottom:12px;">
          <div style="color:#94a3b8;font-size:12px;margin-bottom:4px;">المواد المسحوبة للقطعة:</div>
          ${matsHtml || '<div style="color:#64748b;font-size:11px;">لم يُسجَّل سحب مواد بعد.</div>'}
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">
            <input type="text" class="lm-name" placeholder="اسم المادة (قماش / إسفنج)" style="flex:2;min-width:120px;padding:7px;border-radius:7px;border:1px solid #334155;background:#020617;color:#fff;font-size:12px;font-family:inherit;" />
            <input type="text" class="lm-qty" placeholder="الكمية (5 م)" style="flex:1;min-width:75px;padding:7px;border-radius:7px;border:1px solid #334155;background:#020617;color:#fff;font-size:12px;font-family:inherit;" />
            ${admin ? `<input type="number" class="lm-cost" min="0" placeholder="التكلفة" style="width:75px;padding:7px;border-radius:7px;border:1px solid #f59e0b;background:#020617;color:#fff;font-size:12px;" />` : ''}
            <button type="button" class="lm-add" style="padding:7px 12px;border-radius:7px;border:none;background:#38bdf8;color:#020617;font-weight:bold;font-size:12px;cursor:pointer;">+ إضافة</button>
          </div>
        </div>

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

    const refreshAll = () => {
      openSubDetailModal(item.id, onRefresh);
      if (onRefresh) onRefresh();
    };

    ov.querySelector('.lm-add').onclick = () => {
      const mName = ov.querySelector('.lm-name').value.trim();
      const mQty = ov.querySelector('.lm-qty').value.trim();
      const mCost = admin ? Number((ov.querySelector('.lm-cost')?.value || 0)) : 0;
      if (!mName || !mQty) return;
      const fresh = loadJson(SUB_ITEMS_KEY, []);
      const idx = fresh.findIndex(x => x.id === item.id);
      if (idx >= 0) {
        fresh[idx].materials = fresh[idx].materials || [];
        fresh[idx].materials.push({ name: mName, qty: mQty, cost: mCost });
        saveJson(SUB_ITEMS_KEY, fresh);
        syncSubItemsToAdminTable();
        refreshAll();
      }
    };

    if (admin) {
      ov.querySelectorAll('.lm-edit-mat').forEach(btn => {
        btn.onclick = () => {
          const mIdx = Number(btn.dataset.idx);
          const fresh = loadJson(SUB_ITEMS_KEY, []);
          const idx = fresh.findIndex(x => x.id === item.id);
          if (idx < 0 || !fresh[idx].materials[mIdx]) return;
          const cur = fresh[idx].materials[mIdx];
          const newName = prompt('اسم المادة:', cur.name);
          if (newName === null) return;
          const newQty = prompt('الكمية:', cur.qty);
          if (newQty === null) return;
          const newCost = prompt('التكلفة:', String(cur.cost || 0));
          if (newCost === null) return;
          fresh[idx].materials[mIdx] = { name: newName.trim() || cur.name, qty: newQty.trim() || cur.qty, cost: Number(newCost || 0) };
          saveJson(SUB_ITEMS_KEY, fresh);
          refreshAll();
        };
      });

      ov.querySelectorAll('.lm-del-mat').forEach(btn => {
        btn.onclick = () => {
          if (!confirm('حذف هذه المادة من القطعة؟')) return;
          const mIdx = Number(btn.dataset.idx);
          const fresh = loadJson(SUB_ITEMS_KEY, []);
          const idx = fresh.findIndex(x => x.id === item.id);
          if (idx < 0) return;
          fresh[idx].materials.splice(mIdx, 1);
          saveJson(SUB_ITEMS_KEY, fresh);
          refreshAll();
        };
      });

      ov.querySelector('.lm-edit-sub').onclick = () => {
        ov.remove();
        openCreateOrEditSubModal(item.parentCode, item, () => {
          if (onRefresh) onRefresh();
        });
      };

      ov.querySelector('.lm-del-sub').onclick = () => {
        if (!confirm(`حذف القطعة الفرعية (${item.subCode}) بالكامل؟`)) return;
        const fresh = loadJson(SUB_ITEMS_KEY, []).filter(x => x.id !== item.id);
        saveJson(SUB_ITEMS_KEY, fresh);
        syncSubItemsToAdminTable();
        ov.remove();
        if (onRefresh) onRefresh();
      };
    }

    ov.querySelector('.lm-toggle').onclick = () => {
      const fresh = loadJson(SUB_ITEMS_KEY, []);
      const idx = fresh.findIndex(x => x.id === item.id);
      if (idx >= 0) {
        fresh[idx].status = fresh[idx].status === 'done' ? 'pending' : 'done';
        saveJson(SUB_ITEMS_KEY, fresh);
        syncSubItemsToAdminTable();
        refreshAll();
      }
    };

    ov.querySelector('.lm-wa').onclick = () => {
      const msg = `🔔 تحديث قطعة فرعية: *${item.subCode}*\n• الزبون: ${custName}\n• القسم: ${item.dept}\n• الحالة: ${item.status === 'done' ? 'جاهزة ✅' : 'قيد التنفيذ ⏳'}`;
      window.open(`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(msg)}`, '_blank');
    };
  }

  /* === 3) بناء جدول القطع المرتّب (مثل جدول المواعيد والطلبيات تماماً) === */
  function buildSubTableElement(items, onRefresh) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'overflow-x:auto;border:1px solid #f59e0b;border-radius:12px;background:#020617;direction:rtl;font-family:inherit;';

    if (!items.length) {
      wrap.innerHTML = `<div style="text-align:center;color:#94a3b8;padding:20px;font-size:13px;">لا توجد قطع محوّلة حالياً.</div>`;
      return wrap;
    }

    const rowsHtml = items.map(item => {
      const custName = item.customerName && item.customerName !== 'زبون'
        ? item.customerName
        : getCustomerNameForParent(item.parentCode);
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

    wrap.innerHTML = `
      <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right;">
        <thead>
          <tr style="background:#0b1220;color:#fde68a;">
            <th style="padding:9px 8px;white-space:nowrap;">الطلبية</th>
            <th style="padding:9px 8px;white-space:nowrap;">الزبون</th>
            <th style="padding:9px 8px;white-space:nowrap;">المرحلة</th>
            <th style="padding:9px 8px;white-space:nowrap;">موعد التسليم</th>
            <th style="padding:9px 8px;text-align:center;white-space:nowrap;">الحالة</th>
            <th style="padding:9px 8px;text-align:center;white-space:nowrap;">تفصيل</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    wrap.querySelectorAll('.lst-open-btn').forEach(btn => {
      btn.onclick = () => openSubDetailModal(btn.dataset.id, onRefresh);
    });

    return wrap;
  }

  /* === 4) نافذة لوحة القطع المحوّلة === */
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

    ov.querySelector('#lsbTableHost').appendChild(
      buildSubTableElement(items, () => {
        openSubBoardModal(filterParent);
        injectIntoActiveDepartment();
        renderSubBarsOnCards();
      })
    );
  }

  /* === 5) حقن جدول القطع المحوّلة داخل صفحة القسم المفتوح فقط (تحت الهيدر) === */
  function injectIntoActiveDepartment() {
    const bodyTxt = document.body.innerText || '';
    const oldBox = document.getElementById('laithDeptSubContainer');

    const visibleDepts = DEPARTMENTS.filter(d => bodyTxt.includes(d));
    const isHomePage = visibleDepts.length >= 2;
    if (isHomePage || visibleDepts.length !== 1) {
      if (oldBox) oldBox.remove();
      return;
    }

    const activeDept = visibleDepts[0];
    const items = loadJson(SUB_ITEMS_KEY, []).filter(s => s.dept === activeDept);
    if (items.length === 0) {
      if (oldBox) oldBox.remove();
      return;
    }

    let container = oldBox;
    if (!container) {
      container = document.createElement('div');
      container.id = 'laithDeptSubContainer';
      container.style.cssText = 'max-width:1100px;margin:14px auto;padding:12px;border-radius:14px;background:#0b1220;border:1.5px solid #f59e0b;direction:rtl;font-family:inherit;';
      const header = document.querySelector('header');
      if (header && header.parentElement) {
        header.insertAdjacentElement('afterend', container);
      } else {
        document.body.appendChild(container);
      }
    }

    container.innerHTML = `<div style="color:#fbbf24;font-weight:bold;font-size:14px;margin-bottom:8px;">📦 قطع محوّلة إلى ${activeDept} (${items.length})</div>`;
    container.appendChild(buildSubTableElement(items, () => {
      injectIntoActiveDepartment();
      renderSubBarsOnCards();
    }));
  }

  function ensureToolbarButton() {
    const oldFloat = document.getElementById('laithSubFloatBtn');
    if (oldFloat) oldFloat.remove();

    const subsCount = loadJson(SUB_ITEMS_KEY, []).length;
    let btn = document.getElementById('laithSubTopBtn');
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
    syncSubItemsToAdminTable();
    ensureToolbarButton();
    injectIntoActiveDepartment();
    renderSubBarsOnCards();
  }, 1500);
  setTimeout(() => {
    syncSubItemsToAdminTable();
    ensureToolbarButton();
    injectIntoActiveDepartment();
    renderSubBarsOnCards();
  }, 600);
})();
