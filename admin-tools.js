/* === أدوات الإدارة العامة المستقلة (جدول مواعيد تلقائي + تنبيه 4 أيام + ربط مباشر مع db.orders + نواقص + مصاريف مصنّفة + تقرير + نسخة احتياطية) === */
(function () {
  'use strict';

  const EXPENSES_KEY = 'laith_daily_expenses_list';
  const LOW_STOCK_CACHE_KEY = 'laith_cached_low_stock_items';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const ORDER_MAP_KEY = 'laith_order_seq_map';
  const EXP_CATS = ['عام للمعمل', 'نجارة الغرف', 'نجارة الطقومة', 'قسم التنجيد', 'إكسسوارات', 'طلبية محددة'];
  const STAGES = ['بانتظار البدء', 'نجارة الغرف', 'نجارة الطقومة', 'قسم التنجيد', 'مستودع التجهيز', 'جاهزة للتسليم', 'مسلّمة'];

  function loadJson(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function getCoreDb() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.orders)) return d;
    }
    if (window.db && Array.isArray(window.db.orders)) return window.db;
    return null;
  }

  function saveCoreDb() {
    try {
      if (window.LAITH_CORE && typeof window.LAITH_CORE.saveDb === 'function') {
        window.LAITH_CORE.saveDb();
      } else if (typeof window.saveDb === 'function') {
        window.saveDb();
      }
      if (window.LAITH_CORE && typeof window.LAITH_CORE.render === 'function') {
        window.LAITH_CORE.render();
      } else if (typeof window.render === 'function') {
        window.render();
      }
    } catch (_) {}
  }

  // ربط تعديل موعد التسليم في جدول المواعيد مع الطلبية الأساسية في db.orders حتى لا يرجع للتاريخ القديم
  function syncDueDateToCoreDb(order) {
    const db = getCoreDb();
    if (!db || !Array.isArray(db.orders) || !order) return false;

    const map = loadJson(ORDER_MAP_KEY, {});
    const codeUpper = String(order.code || '').trim().toUpperCase();
    const custClean = String(order.customer || '').trim();

    let matched = db.orders.find(o => {
      if (!o) return false;
      const oId = String(o.id || '').trim().toUpperCase();
      if (oId === codeUpper) return true;
      if (map[oId] && String(map[oId]).trim().toUpperCase() === codeUpper) return true;
      return false;
    });

    if (!matched && custClean) {
      matched = db.orders.find(o => o && String(o.customerName || '').trim() === custClean);
    }

    if (matched) {
      matched.deliveryDate = order.dueDate;
      saveCoreDb();
      return true;
    }
    return false;
  }

  // مزامنة أي تاريخ مُعدّل في db.orders إلى جدول المواعيد تلقائياً (فقط عند عدم وجود تعديل أحدث في الجدول)
  function syncCoreDbToTracker() {
    const db = getCoreDb();
    if (!db || !Array.isArray(db.orders)) return;
    const map = loadJson(ORDER_MAP_KEY, {});
    const list = loadJson(ORDERS_TRACK_KEY, []);
    if (!Array.isArray(list) || !list.length) return;

    let changed = false;
    list.forEach(item => {
      if (!item) return;
      const codeUpper = String(item.code || '').trim().toUpperCase();
      const matched = db.orders.find(o => {
        if (!o) return false;
        const oId = String(o.id || '').trim().toUpperCase();
        return oId === codeUpper || (map[oId] && String(map[oId]).trim().toUpperCase() === codeUpper);
      });
      if (matched && matched.deliveryDate && item.dueDate !== matched.deliveryDate && !item._manualDateLock) {
        item.dueDate = matched.deliveryDate;
        changed = true;
      }
    });
    if (changed) saveJson(ORDERS_TRACK_KEY, list);
  }

  function formatNow() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    let h = d.getHours();
    const min = String(d.getMinutes()).padStart(2, '0');
    const p = h >= 12 ? 'م' : 'ص';
    h = h % 12 || 12;
    return { date: `${yyyy}/${mm}/${dd}`, time: `${String(h).padStart(2, '0')}:${min} ${p}`, iso: `${yyyy}-${mm}-${dd}` };
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    if (isNaN(target.getTime())) return null;
    return Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  }

  function isDeliveredOrder(order) {
    if (!order) return false;
    return order.stage === 'مسلّمة' || order.stage === 'تم التسليم للعميل' || order.stage === 'delivered';
  }

  function getOrderAlertStatus(order) {
    if (isDeliveredOrder(order)) {
      return { type: 'done', label: '✓ مسلّمة', color: '#34d399', border: '#10b981', urgent: false };
    }
    const diff = daysUntil(order.dueDate);
    if (diff === null) return { type: 'nodate', label: 'بدون موعد', color: '#94a3b8', border: '#334155', urgent: false };
    if (diff < 0) return { type: 'late', label: `🔴 متأخرة (${Math.abs(diff)} يوم)`, color: '#fca5a5', border: '#ef4444', urgent: true };
    if (diff === 0) return { type: 'today', label: '🔴 التسليم اليوم!', color: '#fca5a5', border: '#ef4444', urgent: true };
    if (diff <= 4) return { type: 'soon', label: `⚠️ باقي ${diff} ${diff === 1 ? 'يوم' : 'أيام'}`, color: '#fde68a', border: '#f59e0b', urgent: true };
    return { type: 'ok', label: `✓ باقي ${diff} يوم`, color: '#34d399', border: '#10b981', urgent: false };
  }

  function countUrgentOrders() {
    const orders = loadJson(ORDERS_TRACK_KEY, []);
    return orders.filter(o => getOrderAlertStatus(o).urgent).length;
  }

  function formatMoney(num, cur) {
    const v = Math.round((Number(num) || 0) * 100) / 100;
    return cur === 'SYP' ? `${v.toLocaleString('en-US')} ل.س` : `$${v.toLocaleString('en-US')}`;
  }

  function isLoggedIn() {
    const loginBtn = Array.from(document.querySelectorAll('button')).find(
      b => (b.textContent || '').trim().includes('دخول إلى النظام') && b.offsetParent !== null
    );
    return !loginBtn;
  }

  function scanAndCacheLowStock() {
    const results = [];
    const seen = new Set();

    const cards = Array.from(document.querySelectorAll('div')).filter(el => {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return t.includes('منخفض') && (t.includes('$') || t.includes('ل.س')) && t.length < 360 && el.children.length > 1;
    });

    cards.forEach(card => {
      const lines = (card.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
      const name = lines.find(l =>
        !l.includes('تعديل') && !l.includes('$') && !l.includes('ل.س') &&
        !l.includes('منخفض') && !l.includes('الإجمالي:') &&
        !/^[-+1\s]+$/.test(l) &&
        !/^\d+(\.\d+)?\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/.test(l)
      ) || '';
      const qtyLine = lines.find(l => /\d+(\.\d+)?\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/.test(l)) || '';
      if (name && !seen.has(name)) {
        seen.add(name);
        results.push({ name, qtyText: qtyLine || 'رصيد منخفض' });
      }
    });

    const alertEl = Array.from(document.querySelectorAll('div, p, span')).find(el =>
      (el.textContent || '').includes('تنبيه انخفاض رصيد مواد بالمستودع') && el.children.length <= 2
    );
    if (alertEl) {
      const raw = (alertEl.textContent || '').replace(/.*تنبيه انخفاض رصيد مواد بالمستودع:?/, '').trim();
      raw.split('•').map(s => s.trim()).filter(Boolean).forEach(part => {
        if (!seen.has(part)) {
          seen.add(part);
          results.push({ name: part, qtyText: 'منخفض' });
        }
      });
    }

    if (results.length > 0) {
      saveJson(LOW_STOCK_CACHE_KEY, results);
      return results;
    }
    return loadJson(LOW_STOCK_CACHE_KEY, []);
  }

  function openOrderDetailsModal(order, onUpdate, onDelete) {
    const old = document.getElementById('laithOrderDetailModal');
    if (old) old.remove();

    const st = getOrderAlertStatus(order);
    const expenses = loadJson(EXPENSES_KEY, []).filter(e => {
      const ref = String(e.ref || '').trim().toLowerCase();
      return ref && (ref === String(order.code || '').toLowerCase() || ref === String(order.customer || '').toLowerCase());
    });

    let expUsd = 0, expSyp = 0;
    expenses.forEach(x => { if (x.cur === 'SYP') expSyp += Number(x.amt) || 0; else expUsd += Number(x.amt) || 0; });

    const waNum = (order.phone || '').replace(/\D/g, '').replace(/^0/, '963');
    const waMsg = [
      `مرحباً أستاذ ${order.customer || ''}،`,
      `تحديث بخصوص طلبيتكم رقم *${order.code}* من *معمل الليث لتصنيع المفروشات*:`,
      `• الحالة الحالية: *${order.stage}*`,
      order.dueDate ? `• موعد التسليم المتوقع: *${order.dueDate}*` : '',
      order.notes ? `• ملاحظة: ${order.notes}` : ''
    ].filter(Boolean).join('\n');

    const ov = document.createElement('div');
    ov.id = 'laithOrderDetailModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.92);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;box-sizing:border-box;';
    ov.innerHTML = `
      <div style="width:100%;max-width:520px;max-height:90vh;overflow-y:auto;background:#0b1220;border:2px solid ${st.border};border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:16px;">📋 تفصيل كامل — طلبية ${order.code}</h3>
          <button id="lodClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;font-size:12px;">
          <div style="padding:8px;border-radius:10px;background:#020617;border:1px solid #1e293b;">
            <div style="color:#94a3b8;font-size:11px;">الزبون</div>
            <strong style="font-size:14px;color:#f8fafc;">${order.customer || '-'}</strong>
          </div>
          <div style="padding:8px;border-radius:10px;background:#020617;border:1px solid ${st.border};">
            <div style="color:#94a3b8;font-size:11px;">موعد التسليم</div>
            <strong style="font-size:13px;color:${st.color};">${order.dueDate || 'غير محدد'} (${st.label})</strong>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;background:#020617;padding:10px;border-radius:10px;border:1px solid #1e293b;margin-bottom:12px;">
          <label style="font-size:12px;color:#cbd5e1;">وين صارت الطلبية (المرحلة الحالية):
            <select id="lodStage" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fbbf24;font-weight:bold;">
              ${STAGES.map(s => `<option value="${s}" ${order.stage === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </label>
          <label style="font-size:12px;color:#cbd5e1;">تعديل موعد التسليم (يتحدث تلقائياً بالبرنامج):
            <input id="lodDate" type="date" value="${order.dueDate || ''}" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;box-sizing:border-box;" />
          </label>
          <label style="font-size:12px;color:#cbd5e1;">تفاصيل وملاحظات (شو صار فيها):
            <textarea id="lodNotes" rows="3" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;box-sizing:border-box;font-family:inherit;">${order.notes || ''}</textarea>
          </label>
          <button id="lodSave" type="button" style="padding:9px;border-radius:8px;border:none;background:#10b981;color:#020617;font-weight:bold;cursor:pointer;">💾 حفظ التحديث ومزامنة الموعد</button>
        </div>

        <div style="margin-bottom:12px;">
          <div style="font-size:12px;color:#fbbf24;font-weight:bold;margin-bottom:6px;">💸 المصاريف النثرية المربوطة بها (${expenses.length}):</div>
          ${expenses.length ? `
            <div style="display:flex;flex-direction:column;gap:4px;">
              ${expenses.map(e => `<div style="padding:6px 8px;border-radius:8px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;font-size:12px;"><span>${e.title} <small style="color:#94a3b8;">(${e.date})</small></span><strong style="color:#f87171;">${formatMoney(e.amt, e.cur)}</strong></div>`).join('')}
              <div style="font-size:11px;color:#94a3b8;text-align:left;margin-top:2px;">المجموع: <strong style="color:#fbbf24;">${formatMoney(expUsd, 'USD')}</strong> ${expSyp > 0 ? `| <strong style="color:#38bdf8;">${formatMoney(expSyp, 'SYP')}</strong>` : ''}</div>
            </div>
          ` : `<div style="font-size:11px;color:#94a3b8;padding:8px;background:#020617;border-radius:8px;">لا توجد مصاريف نثرية مربوطة بـ ${order.code} بعد.</div>`}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <button id="lodDelete" type="button" style="padding:7px 10px;border-radius:8px;border:1px solid #ef4444;background:#450a0a;color:#fecaca;font-weight:bold;cursor:pointer;font-size:11px;">🗑️ حذف من الجدول</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${waNum ? `<a href="https://wa.me/${waNum}?text=${encodeURIComponent(waMsg)}" target="_blank" style="padding:8px 14px;border-radius:8px;background:#22c55e;color:#020617;font-weight:bold;text-decoration:none;font-size:12px;">📲 واتساب الزبون</a>` : ''}
            <button id="lodCopy" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;font-size:12px;">📋 نسخ الملخص</button>
          </div>
        </div>
      </div>`;

    document.body.appendChild(ov);
    document.getElementById('lodClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.getElementById('lodCopy').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(waMsg).catch(() => {}); };
    document.getElementById('lodDelete').onclick = () => {
      if (window.confirm(`حذف الطلبية ${order.code} من جدول المواعيد؟`)) {
        onDelete(order);
        ov.remove();
      }
    };
    document.getElementById('lodSave').onclick = () => {
      order.stage = document.getElementById('lodStage').value;
      order.dueDate = document.getElementById('lodDate').value;
      order.notes = document.getElementById('lodNotes').value.trim();
      order.updatedAt = formatNow().date + ' ' + formatNow().time;
      order._manualDateLock = true;
      // مزامنة التاريخ مباشرة إلى الطلبية الأساسية في db.orders حتى لا يعود أبداً للتاريخ القديم
      syncDueDateToCoreDb(order);
      onUpdate(order);
      ov.remove();
    };
  }

  function openAdminModal(initialTab) {
    const old = document.getElementById('laithAdminToolsModal');
    if (old) old.remove();

    syncCoreDbToTracker();

    let activeTab = initialTab || (countUrgentOrders() > 0 ? 'orders' : 'lowstock');
    let showManualOrderForm = false;

    const overlay = document.createElement('div');
    overlay.id = 'laithAdminToolsModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:720px;max-height:90vh;overflow-y:auto;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:16px;">⚙️ أدوات الإدارة العامة — معمل الليث</h3>
          <button id="latClose" type="button" style="width:32px;height:32px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;font-size:15px;">✕</button>
        </div>

        <div id="latTabs" style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" data-tab="orders" style="flex:1;min-width:110px;padding:8px 6px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">📅 المواعيد والطلبيات</button>
          <button type="button" data-tab="lowstock" style="flex:1;min-width:90px;padding:8px 6px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">🛒 النواقص</button>
          <button type="button" data-tab="expenses" style="flex:1;min-width:90px;padding:8px 6px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">💸 المصاريف</button>
          <button type="button" data-tab="report" style="flex:1;min-width:90px;padding:8px 6px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">📊 تقرير سريع</button>
          <button type="button" data-tab="backup" style="flex:1;min-width:95px;padding:8px 6px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">💾 نسخة احتياطية</button>
        </div>

        <div id="latBody"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('latClose').onclick = () => overlay.remove();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

    function renderTab() {
      const urgentCount = countUrgentOrders();
      overlay.querySelectorAll('#latTabs button').forEach(btn => {
        const isAct = btn.dataset.tab === activeTab;
        btn.style.background = isAct ? '#f59e0b' : '#111827';
        btn.style.color = isAct ? '#020617' : '#e2e8f0';
        btn.style.borderColor = isAct ? '#f59e0b' : '#334155';
        if (btn.dataset.tab === 'orders') {
          btn.innerHTML = urgentCount > 0 ? `📅 المواعيد <span style="background:#ef4444;color:#fff;padding:1px 5px;border-radius:99px;font-size:10px;margin-right:2px;">${urgentCount}</span>` : '📅 المواعيد والطلبيات';
        }
      });

      const body = document.getElementById('latBody');

      if (activeTab === 'orders') {
        const list = loadJson(ORDERS_TRACK_KEY, []);
        const activeOrders = list.filter(o => !isDeliveredOrder(o)).sort((a, b) => {
          const sa = getOrderAlertStatus(a), sb = getOrderAlertStatus(b);
          if (sa.urgent !== sb.urgent) return sa.urgent ? -1 : 1;
          return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
        });
        const deliveredOrders = list.filter(isDeliveredOrder).sort((a, b) =>
          (b.dueDate || '').localeCompare(a.dueDate || '')
        );

        const renderRows = (arr) => arr.map(o => {
          const st = getOrderAlertStatus(o);
          return `
            <tr style="border-bottom:1px solid #1e293b;">
              <td style="padding:8px 10px;font-weight:bold;color:#fbbf24;">${o.code}</td>
              <td style="padding:8px 10px;color:#f8fafc;font-weight:bold;">${o.customer}</td>
              <td style="padding:8px 10px;color:#38bdf8;">${o.stage}</td>
              <td style="padding:8px 10px;color:#cbd5e1;white-space:nowrap;">${o.dueDate || '—'}</td>
              <td style="padding:8px 10px;white-space:nowrap;"><span style="font-size:10px;padding:2px 7px;border-radius:6px;background:#111827;border:1px solid ${st.border};color:${st.color};font-weight:bold;">${st.label}</span></td>
              <td style="padding:8px 10px;text-align:center;">
                <button type="button" data-open-ord="${o.id}" style="padding:4px 9px;border-radius:7px;border:1px solid #f59e0b;background:#1e1b0b;color:#fbbf24;font-size:11px;font-weight:bold;cursor:pointer;white-space:nowrap;">👁️ فتح</button>
              </td>
            </tr>`;
        }).join('');

        body.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <div style="font-size:12px;color:#94a3b8;">الطلبيات قيد العمل (تنبيه قبل <strong style="color:#fde68a;">4 أيام</strong>):</div>
            <button id="loToggleForm" type="button" style="padding:6px 10px;border-radius:8px;border:1px solid #10b981;background:#052e16;color:#34d399;font-weight:bold;font-size:11px;cursor:pointer;">${showManualOrderForm ? '✕ إخفاء الإضافة اليدوية' : '+ إضافة يدوية'}</button>
          </div>

          ${showManualOrderForm ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:7px;background:#020617;padding:10px;border-radius:10px;border:1px solid #10b981;margin-bottom:12px;">
              <input id="loCode" type="text" placeholder="رقم الطلبية (L1)" style="padding:7px;border-radius:8px;border:1px solid #f59e0b;background:#0b1220;color:#fbbf24;font-weight:bold;font-size:12px;" />
              <input id="loCustomer" type="text" placeholder="اسم الزبون" style="padding:7px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:12px;" />
              <input id="loPhone" type="tel" placeholder="موبايل (اختياري)" style="padding:7px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:12px;" />
              <input id="loDue" type="date" style="padding:7px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:12px;" />
              <select id="loStage" style="padding:7px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-size:12px;">
                ${STAGES.map(s => `<option value="${s}">${s}</option>`).join('')}
              </select>
              <input id="loNotes" type="text" placeholder="ملاحظة سريعة..." style="padding:7px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;font-size:12px;" />
              <button id="loAdd" type="button" style="grid-column:1/-1;padding:8px;border-radius:8px;border:none;background:#10b981;color:#020617;font-weight:bold;cursor:pointer;font-size:12px;">💾 حفظ بالجدول</button>
            </div>
          ` : ''}

          <div style="overflow-x:auto;border:1px solid #1e293b;border-radius:10px;background:#020617;margin-bottom:12px;">
            <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right;min-width:520px;">
              <thead>
                <tr style="background:#0f172a;color:#fbbf24;border-bottom:1px solid #334155;">
                  <th style="padding:8px 10px;">الطلبية</th>
                  <th style="padding:8px 10px;">الزبون</th>
                  <th style="padding:8px 10px;">المرحلة</th>
                  <th style="padding:8px 10px;">موعد التسليم</th>
                  <th style="padding:8px 10px;">الحالة</th>
                  <th style="padding:8px 10px;text-align:center;">تفصيل</th>
                </tr>
              </thead>
              <tbody>
                ${activeOrders.length ? renderRows(activeOrders) : `
                  <tr>
                    <td colspan="6" style="padding:18px;text-align:center;color:#94a3b8;">
                      لا توجد طلبيات قيد العمل حالياً
                    </td>
                  </tr>
                `}
              </tbody>
            </table>
          </div>

          ${deliveredOrders.length ? `
            <details style="border:1px solid #10b981;border-radius:10px;background:#020617;overflow:hidden;">
              <summary style="padding:9px 12px;background:#052e16;color:#34d399;font-weight:bold;font-size:12px;cursor:pointer;">
                ✓ الطلبيات المسلّمة (${deliveredOrders.length})
              </summary>
              <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right;min-width:520px;">
                  <thead>
                    <tr style="background:#0f172a;color:#94a3b8;border-bottom:1px solid #1e293b;">
                      <th style="padding:7px 10px;">الطلبية</th>
                      <th style="padding:7px 10px;">الزبون</th>
                      <th style="padding:7px 10px;">المرحلة</th>
                      <th style="padding:7px 10px;">موعد التسليم</th>
                      <th style="padding:7px 10px;">الحالة</th>
                      <th style="padding:7px 10px;text-align:center;">تفصيل</th>
                    </tr>
                  </thead>
                  <tbody>${renderRows(deliveredOrders)}</tbody>
                </table>
              </div>
            </details>
          ` : ''}
        `;

        document.getElementById('loToggleForm').onclick = () => {
          showManualOrderForm = !showManualOrderForm;
          renderTab();
        };

        const addBtn = document.getElementById('loAdd');
        if (addBtn) {
          addBtn.onclick = () => {
            const code = (document.getElementById('loCode').value || '').trim().toUpperCase() || ('L' + (list.length + 1));
            const customer = (document.getElementById('loCustomer').value || '').trim() || 'زبون';
            const phone = (document.getElementById('loPhone').value || '').trim();
            const dueDate = document.getElementById('loDue').value;
            const stage = document.getElementById('loStage').value;
            const notes = (document.getElementById('loNotes').value || '').trim();
            const existingIdx = list.findIndex(x => x.code.toUpperCase() === code);
            const rec = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), code, customer, phone, dueDate, stage, notes, _manualDateLock: true, updatedAt: formatNow().date };
            if (existingIdx >= 0) {
              rec.id = list[existingIdx].id;
              list[existingIdx] = rec;
            } else {
              list.unshift(rec);
            }
            saveJson(ORDERS_TRACK_KEY, list);
            syncDueDateToCoreDb(rec);
            showManualOrderForm = false;
            renderTab();
            mountHeaderButton();
          };
        }

        body.querySelectorAll('[data-open-ord]').forEach(btn => {
          btn.onclick = () => {
            const ord = list.find(x => x.id === btn.dataset.openOrd);
            if (!ord) return;
            openOrderDetailsModal(
              ord,
              updated => {
                const i = list.findIndex(x => x.id === updated.id);
                if (i >= 0) list[i] = updated;
                saveJson(ORDERS_TRACK_KEY, list);
                renderTab();
                mountHeaderButton();
              },
              deleted => {
                const i = list.findIndex(x => x.id === deleted.id);
                if (i >= 0) list.splice(i, 1);
                saveJson(ORDERS_TRACK_KEY, list);
                renderTab();
                mountHeaderButton();
              }
            );
          };
        });
      }

      if (activeTab === 'lowstock') {
        const items = scanAndCacheLowStock();
        const waText = [
          '🛒 *قائمة نواقص ومشتريات المستودع*',
          'معمل الليث لتصنيع المفروشات — جرمانا',
          `التاريخ: ${formatNow().date}`,
          '────────────────────',
          ...(items.length ? items.map(i => `• ${i.name} (${i.qtyText})`) : ['لا توجد نواقص مسجلة حالياً'])
        ].join('\n');

        body.innerHTML = `
          <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">تجميع تلقائي لكل المواد المنخفضة (يُحفظ تلقائياً عند فتح المستودع):</div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;max-height:260px;overflow-y:auto;">
            ${items.length ? items.map(i => `
              <div style="padding:9px 12px;border-radius:10px;background:#020617;border:1px solid #ef4444;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span style="font-size:13px;font-weight:bold;color:#f8fafc;">⚠️ ${i.name}</span>
                <span style="font-size:12px;color:#fca5a5;white-space:nowrap;">${i.qtyText}</span>
              </div>
            `).join('') : `<div style="padding:14px;border-radius:10px;background:#020617;border:1px solid #334155;text-align:center;color:#94a3b8;font-size:13px;">لا توجد نواقص محفوظة بعد — افتح قسم المستودع مرة واحدة ليتم حفظها</div>`}
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            <button id="latCopyLow" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;">📋 نسخ القائمة</button>
            <button id="latWaLow" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 إرسال واتساب</button>
          </div>
        `;

        document.getElementById('latCopyLow').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(waText).catch(() => {}); };
        document.getElementById('latWaLow').onclick = () => window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank');
      }

      if (activeTab === 'expenses') {
        const list = loadJson(EXPENSES_KEY, []);
        let sumUsd = 0, sumSyp = 0;
        list.forEach(x => { if (x.cur === 'SYP') sumSyp += Number(x.amt) || 0; else sumUsd += Number(x.amt) || 0; });

        body.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;background:#020617;padding:10px;border-radius:10px;border:1px solid #1e293b;margin-bottom:12px;">
            <select id="latExpCat" style="padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#0b1220;color:#fbbf24;font-weight:bold;">
              ${EXP_CATS.map(c => `<option value="${c}">${c}</option>`).join('')}
            </select>
            <input id="latExpRef" type="text" placeholder="رقم طلبية (مثلاً L1) أو اسم الزبون" style="padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;display:none;" />
            <input id="latExpTitle" type="text" placeholder="البيان (كهرباء، نقل، ضيافة، خشب...)" style="grid-column:1/-1;padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;" />
            <input id="latExpAmt" type="number" step="any" placeholder="المبلغ" style="padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;" />
            <select id="latExpCur" style="padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;">
              <option value="SYP">ل.س</option>
              <option value="USD">$</option>
            </select>
            <button id="latExpAdd" type="button" style="padding:8px 12px;border-radius:8px;border:none;background:#10b981;color:#020617;font-weight:bold;cursor:pointer;">+ إضافة مصروف</button>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <div style="flex:1;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #f59e0b;font-size:12px;">إجمالي المصاريف ($): <strong style="color:#fbbf24;">${formatMoney(sumUsd, 'USD')}</strong></div>
            <div style="flex:1;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #38bdf8;font-size:12px;">إجمالي المصاريف (ل.س): <strong style="color:#38bdf8;">${formatMoney(sumSyp, 'SYP')}</strong></div>
          </div>

          <div style="display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;">
            ${list.length ? list.map((x, idx) => `
              <div style="padding:8px 10px;border-radius:8px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <div>
                  <div style="font-size:13px;font-weight:bold;color:#f8fafc;">${x.title} <span style="font-size:10px;color:#fbbf24;background:#1e1b0b;border:1px solid #f59e0b;padding:1px 6px;border-radius:6px;margin-right:4px;">${x.cat || 'عام للمعمل'}${x.ref ? ' • ' + x.ref : ''}</span></div>
                  <div style="font-size:11px;color:#94a3b8;">${x.date} — ${x.time}</div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="color:#f87171;font-size:13px;white-space:nowrap;">${formatMoney(x.amt, x.cur)}</strong>
                  <button type="button" data-del-exp="${idx}" style="background:#450a0a;color:#fecaca;border:1px solid #ef4444;border-radius:6px;padding:3px 7px;cursor:pointer;font-size:11px;">حذف</button>
                </div>
              </div>
            `).join('') : `<div style="padding:12px;text-align:center;color:#94a3b8;font-size:12px;">لا توجد مصاريف مسجلة بعد</div>`}
          </div>
        `;

        const catSel = document.getElementById('latExpCat');
        const refInp = document.getElementById('latExpRef');
        catSel.onchange = () => {
          refInp.style.display = catSel.value === 'طلبية محددة' ? 'block' : 'none';
        };

        document.getElementById('latExpAdd').onclick = () => {
          const t = (document.getElementById('latExpTitle').value || '').trim();
          const a = Number(document.getElementById('latExpAmt').value) || 0;
          const c = document.getElementById('latExpCur').value;
          const cat = catSel.value;
          const ref = cat === 'طلبية محددة' ? (refInp.value || '').trim() : '';
          if (!t || !a) return;
          const st = formatNow();
          list.unshift({ title: t, amt: a, cur: c, cat, ref, date: st.date, time: st.time });
          saveJson(EXPENSES_KEY, list.slice(0, 300));
          renderTab();
        };

        body.querySelectorAll('[data-del-exp]').forEach(btn => {
          btn.onclick = () => {
            const idx = Number(btn.dataset.delExp);
            list.splice(idx, 1);
            saveJson(EXPENSES_KEY, list);
            renderTab();
          };
        });
      }

      if (activeTab === 'report') {
        const lowItems = scanAndCacheLowStock();
        const expList = loadJson(EXPENSES_KEY, []);
        const urgentOrd = countUrgentOrders();
        const allOrd = loadJson(ORDERS_TRACK_KEY, []).length;
        let expUsd = 0, expSyp = 0;
        expList.forEach(x => { if (x.cur === 'SYP') expSyp += Number(x.amt) || 0; else expUsd += Number(x.amt) || 0; });

        const st = formatNow();
        const waText = [
          '📊 *تقرير الإدارة السريع — معمل الليث*',
          `التاريخ: ${st.date} — ${st.time}`,
          '────────────────────',
          `📅 طلبيات متابعة: *${allOrd}* (منها مستعجلة/قريبة ≤4 أيام: *${urgentOrd}*)`,
          `⚠️ مواد منخفضة الرصيد: *${lowItems.length}*`,
          `💸 مصاريف يومية ($): *${formatMoney(expUsd, 'USD')}*`,
          `💵 مصاريف يومية (ل.س): *${formatMoney(expSyp, 'SYP')}*`
        ].join('\n');

        body.innerHTML = `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
            <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid ${urgentOrd > 0 ? '#ef4444' : '#10b981'};">
              <div style="font-size:11px;color:#94a3b8;">طلبيات قريبة (≤ 4 أيام)</div>
              <div style="font-size:20px;font-weight:bold;color:${urgentOrd > 0 ? '#fca5a5' : '#34d399'};">${urgentOrd} / ${allOrd}</div>
            </div>
            <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #ef4444;">
              <div style="font-size:11px;color:#94a3b8;">نواقص المستودع</div>
              <div style="font-size:20px;font-weight:bold;color:#fca5a5;">${lowItems.length} صنف</div>
            </div>
            <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #f59e0b;">
              <div style="font-size:11px;color:#94a3b8;">مصاريف ($)</div>
              <div style="font-size:18px;font-weight:bold;color:#fbbf24;">${formatMoney(expUsd, 'USD')}</div>
            </div>
            <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #38bdf8;">
              <div style="font-size:11px;color:#94a3b8;">مصاريف (ل.س)</div>
              <div style="font-size:18px;font-weight:bold;color:#38bdf8;">${formatMoney(expSyp, 'SYP')}</div>
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            <button id="latCopyRep" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;">📋 نسخ التقرير</button>
            <button id="latWaRep" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 إرسال واتساب</button>
          </div>
        `;

        document.getElementById('latCopyRep').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(waText).catch(() => {}); };
        document.getElementById('latWaRep').onclick = () => window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank');
      }

      if (activeTab === 'backup') {
        body.innerHTML = `
          <div style="font-size:13px;color:#cbd5e1;margin-bottom:12px;line-height:1.6;">
            احفظ نسخة احتياطية من كل بيانات المعمل المحلية (المواعيد، الأقسام، النواقص، سطور الكشف، المصاريف، الإعدادات) على جهازك:
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button id="latDownloadBak" type="button" style="flex:1;min-width:160px;padding:12px;border-radius:10px;border:none;background:#f59e0b;color:#020617;font-weight:bold;font-size:13px;cursor:pointer;">⬇️ تحميل نسخة احتياطية (JSON)</button>
            <label style="flex:1;min-width:160px;padding:12px;border-radius:10px;border:1px solid #38bdf8;background:#0f172a;color:#38bdf8;font-weight:bold;font-size:13px;cursor:pointer;text-align:center;">
              ⬆️ استرجاع نسخة محفوظة
              <input id="latRestoreFile" type="file" accept=".json,application/json" style="display:none;" />
            </label>
          </div>
          <div id="latBakMsg" style="margin-top:10px;font-size:12px;color:#34d399;text-align:center;"></div>
        `;

        document.getElementById('latDownloadBak').onclick = () => {
          const dump = {};
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            dump[k] = localStorage.getItem(k);
          }
          const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `allaith-backup-${formatNow().date.replace(/\//g, '-')}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          document.getElementById('latBakMsg').textContent = '✓ تم تحميل النسخة الاحتياطية على جهازك بنجاح.';
        };

        document.getElementById('latRestoreFile').onchange = (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const data = JSON.parse(String(reader.result || '{}'));
              localStorage.setItem('laith_block_cloud_overwrite', '1');
              if (data && Array.isArray(data.orders)) {
                localStorage.setItem('al_laith_royal_erp_v3_db', JSON.stringify(data));
              } else {
                Object.keys(data).forEach(k => localStorage.setItem(k, data[k]));
              }
              document.getElementById('latBakMsg').textContent = '✓ تم الاسترجاع والحماية بنجاح! رح يتحدّث التطبيق الآن...';
              setTimeout(() => window.location.reload(), 900);
            } catch (_) {
              document.getElementById('latBakMsg').style.color = '#f87171';
              document.getElementById('latBakMsg').textContent = '⚠️ الملف غير صالح للاسترجاع.';
            }
          };
          reader.readAsText(file);
        };
      }
    }

    overlay.querySelectorAll('#latTabs button').forEach(btn => {
      btn.onclick = () => {
        activeTab = btn.dataset.tab;
        renderTab();
      };
    });

    renderTab();
  }

  function findTopToolbarAnchor() {
    const backBtn = document.getElementById('laithBackBtn');
    if (backBtn && backBtn.parentElement && !backBtn.style.position.includes('fixed')) {
      return { parent: backBtn.parentElement, ref: backBtn.nextSibling };
    }
    const homeBtn = Array.from(document.querySelectorAll('button, a')).find(el =>
      (el.textContent || '').trim().includes('الصفحة الرئيسية')
    );
    if (homeBtn && homeBtn.parentElement) {
      return { parent: homeBtn.parentElement, ref: homeBtn.nextSibling };
    }
    return null;
  }

  function mountHeaderButton() {
    if (!document.body) return;
    scanAndCacheLowStock();

    let btn = document.getElementById('laithAdminFab');
    if (!isLoggedIn()) {
      if (btn) btn.remove();
      return;
    }

    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'laithAdminFab';
      btn.type = 'button';
      btn.onclick = () => openAdminModal(countUrgentOrders() > 0 ? 'orders' : 'lowstock');
    }

    const urgent = countUrgentOrders();
    btn.innerHTML = urgent > 0
      ? `⚙️ أدوات الإدارة <span style="background:#ef4444;color:#fff;padding:1px 6px;border-radius:99px;font-size:10px;margin-right:4px;">${urgent}</span>`
      : '⚙️ أدوات الإدارة';

    const anchor = findTopToolbarAnchor();
    if (anchor) {
      btn.style.cssText = 'background:#f59e0b;color:#020617;border:1.5px solid #fbbf24;border-radius:10px;padding:6px 11px;font-weight:bold;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;';
      if (btn.parentElement !== anchor.parent || btn.nextSibling !== anchor.ref) {
        anchor.parent.insertBefore(btn, anchor.ref);
      }
    } else if (!btn.parentElement) {
      btn.style.cssText = 'position:fixed;top:12px;left:12px;z-index:999991;background:#f59e0b;color:#020617;border:1.5px solid #020617;border-radius:10px;padding:6px 11px;font-weight:bold;font-size:12px;cursor:pointer;font-family:inherit;';
      document.body.appendChild(btn);
    }
  }

  setInterval(mountHeaderButton, 2000);
  setTimeout(mountHeaderButton, 600);
})();

/* === إصلاح أزرار تعديل وحذف فواتير الشراء وربطها بالمستودع والمزامنة === */
(function () {
  'use strict';

  function findDbObject() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.purchases)) return d;
    }
    if (window.db && Array.isArray(window.db.purchases)) {
      return window.db;
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const raw = localStorage.getItem(k);
        if (!raw || !raw.includes('"purchases"')) continue;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.purchases)) {
          parsed._storageKey = k;
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveDbSafe(db) {
    if (!db) return;
    try {
      if (window.LAITH_CORE && typeof window.LAITH_CORE.saveDb === 'function') {
        window.LAITH_CORE.saveDb();
      } else if (typeof window.saveDb === 'function') {
        window.saveDb();
      }
      if (window.LAITH_CORE && typeof window.LAITH_CORE.render === 'function') {
        window.LAITH_CORE.render();
      } else if (typeof window.render === 'function') {
        window.render();
      }
    } catch (_) {}
  }

  function showMsg(txt) {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.showToast === 'function') {
      window.LAITH_CORE.showToast(txt);
    } else {
      try { console.log('[LAITH]', txt); } catch (_) {}
    }
  }

  function adjustStock(db, pur, delta) {
    if (!db || !Array.isArray(db.inventory) || !pur || !delta) return;
    const targetName = String(pur.matName || pur.name || '').trim();
    const mat = db.inventory.find(item =>
      (pur.matId && item && item.id === pur.matId) ||
      (targetName && item && String(item.name || '').trim() === targetName)
    );
    if (!mat) return;
    const curQty = Number(mat.qty || 0);
    mat.qty = Math.max(0, Number((curQty + delta).toFixed(4)));
  }

  function resolvePurchase(db, pId, fallbackIndex) {
    if (!db || !Array.isArray(db.purchases)) return { pur: null, idx: -1 };
    if (pId) {
      const cleanId = String(pId).replace(/^#+/, '').trim();
      const idx = db.purchases.findIndex(x =>
        x && (String(x.id).toLowerCase() === cleanId.toLowerCase() ||
              String(x.id).toLowerCase() === ('p-' + cleanId).toLowerCase())
      );
      if (idx >= 0) return { pur: db.purchases[idx], idx };
    }
    if (typeof fallbackIndex === 'number' && fallbackIndex >= 0 && fallbackIndex < db.purchases.length) {
      return { pur: db.purchases[fallbackIndex], idx: fallbackIndex };
    }
    return { pur: null, idx: -1 };
  }

  function openEditModal(pId, fallbackIndex) {
    const db = findDbObject();
    const { pur } = resolvePurchase(db, pId, fallbackIndex);
    if (!pur) {
      showMsg('تعذر العثور على بيانات الفاتورة');
      return;
    }

    const old = document.getElementById('laithEditPurModal');
    if (old) old.remove();

    const cur = pur.currency === 'SYP' ? 'SYP' : 'USD';
    const ov = document.createElement('div');
    ov.id = 'laithEditPurModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;';

    ov.innerHTML = `
      <div style="width:100%;max-width:420px;padding:18px;border-radius:18px;background:#0f131c;border:1.5px solid #f59e0b;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:8px;margin-bottom:10px;border-bottom:1px solid rgba(148,163,184,0.2);">
          <strong style="color:#fcd34d;font-size:15px;">✏️ تعديل فاتورة #${pur.id} — ${pur.matName || ''}</strong>
          <button type="button" id="lepClose" style="background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div>
            <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">الكمية (${pur.unit || ''}) *</label>
            <input id="lepQty" type="number" step="any" value="${pur.qty}" style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
          </div>
          <div style="display:flex;gap:8px;">
            <div style="flex:1;">
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">سعر الوحدة *</label>
              <input id="lepPrice" type="number" step="any" value="${pur.unitPrice || 0}" style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </div>
            <div style="width:105px;">
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">العملة</label>
              <select id="lepCur" style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;">
                <option value="USD" ${cur === 'USD' ? 'selected' : ''}>$ USD</option>
                <option value="SYP" ${cur === 'SYP' ? 'selected' : ''}>ل.س</option>
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <div style="flex:1;">
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">المورد</label>
              <input id="lepSup" type="text" value="${pur.supplier || ''}" style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </div>
            <div style="width:140px;">
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:4px;">التاريخ</label>
              <input id="lepDate" type="date" value="${pur.date || ''}" style="width:100%;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" id="lepCancel" style="padding:8px 12px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">إلغاء</button>
          <button type="button" id="lepSave" style="padding:8px 14px;border-radius:8px;border:none;background:#f59e0b;color:#020617;font-weight:bold;cursor:pointer;">💾 حفظ التعديل</button>
        </div>
      </div>
    `;

    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#lepClose').onclick = close;
    ov.querySelector('#lepCancel').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });

    ov.querySelector('#lepSave').onclick = () => {
      const oldQty = Number(pur.qty || 0);
      const newQty = Number(ov.querySelector('#lepQty').value || 0);
      const newPrice = Number(ov.querySelector('#lepPrice').value || 0);
      const newCur = ov.querySelector('#lepCur').value === 'SYP' ? 'SYP' : 'USD';
      const newSup = ov.querySelector('#lepSup').value.trim();
      const newDate = ov.querySelector('#lepDate').value || pur.date;

      if (newQty <= 0) {
        showMsg('أدخل كمية صحيحة أكبر من 0');
        return;
      }

      adjustStock(db, pur, newQty - oldQty);
      pur.qty = newQty;
      pur.unitPrice = newPrice;
      pur.currency = newCur;
      pur.total = Number((newQty * newPrice).toFixed(2));
      pur.supplier = newSup;
      pur.date = newDate;

      saveDbSafe(db);
      showMsg(`تم تعديل الفاتورة #${pur.id}`);
      close();
    };
  }

  function deletePurchaseById(pId, fallbackIndex) {
    const db = findDbObject();
    const { pur, idx } = resolvePurchase(db, pId, fallbackIndex);
    if (!pur || idx < 0) {
      showMsg('تعذر العثور على الفاتورة لحذفها');
      return;
    }

    const info = pur.matName ? ` (${pur.matName} — ${pur.qty} ${pur.unit || ''})` : '';
    if (!window.confirm(`هل أنت متأكد من حذف الفاتورة #${pur.id}${info} وتعديل رصيد المستودع؟`)) return;

    adjustStock(db, pur, -Number(pur.qty || 0));
    db.purchases.splice(idx, 1);
    saveDbSafe(db);
    showMsg(`تم حذف الفاتورة #${pur.id}`);
  }

  function extractId(txt) {
    const m = String(txt || '').match(/P-[A-Za-z0-9_-]+/i);
    return m ? m[0] : '';
  }

  function attachDirectHandlers() {
    const grid = document.getElementById('purchasesHistoryGrid');
    if (!grid) return;

    const cards = Array.from(grid.children).filter(el => el && el.nodeType === 1);
    cards.forEach((card, index) => {
      const pId = extractId(card.textContent || '');
      card.dataset.laithPurId = pId;
      card.dataset.laithPurIdx = String(index);

      let bar = card.querySelector('.laith-pur-actions');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'laith-pur-actions';
        bar.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;position:relative;z-index:5;';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-xs btn-sky laith-edit-pur-btn';
        editBtn.textContent = '✏️ تعديل';
        editBtn.style.cssText = 'pointer-events:auto;cursor:pointer;';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-xs btn-crimson laith-del-pur-btn';
        delBtn.textContent = '🗑️ حذف';
        delBtn.style.cssText = 'pointer-events:auto;cursor:pointer;';

        editBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          openEditModal(card.dataset.laithPurId, Number(card.dataset.laithPurIdx));
        }, true);

        delBtn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          deletePurchaseById(card.dataset.laithPurId, Number(card.dataset.laithPurIdx));
        }, true);

        bar.appendChild(editBtn);
        bar.appendChild(delBtn);
        card.appendChild(bar);
      }
    });
  }

  document.addEventListener('click', e => {
    const target = e.target && e.target.closest ? e.target : null;
    if (!target) return;
    const card = target.closest('#purchasesHistoryGrid > div');
    if (!card) return;

    const btn = target.closest('button');
    if (!btn) return;
    const label = (btn.textContent || '').trim();
    const pId = card.dataset.laithPurId || extractId(card.textContent || '');
    const idx = Number(card.dataset.laithPurIdx || -1);

    if (label.includes('حذف')) {
      e.preventDefault();
      e.stopPropagation();
      deletePurchaseById(pId, idx);
    } else if (label.includes('تعديل')) {
      e.preventDefault();
      e.stopPropagation();
      openEditModal(pId, idx);
    }
  }, true);

  setInterval(attachDirectHandlers, 2000);
  setTimeout(attachDirectHandlers, 300);
})();

/* === حساب دقيق للإجمالي (العدد × السعر) من بيانات المادة بدون تخبيص الأرقام === */
(function () {
  'use strict';

  function getInventoryList() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.inventory)) return d.inventory;
    }
    if (window.db && Array.isArray(window.db.inventory)) {
      return window.db.inventory;
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const raw = localStorage.getItem(k);
        if (!raw || !raw.includes('"inventory"')) continue;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.inventory)) return parsed.inventory;
      }
    } catch (_) {}
    return [];
  }

  function toNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (!v) return null;
    const s = String(v).replace(/,/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const m = s.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : null;
  }

  function findCardTitle(card) {
    const inv = getInventoryList();
    const cardText = (card.innerText || card.textContent || '');
    for (const item of inv) {
      if (item && item.name && cardText.includes(String(item.name).trim())) {
        return item;
      }
    }
    return null;
  }

  function readQtyFromCard(card) {
    const nodes = Array.from(card.querySelectorAll('div, span, strong, b, p')).filter(el => {
      if (el.children.length > 0) return false;
      const t = (el.textContent || '').trim();
      if (!t || t.includes('الإجمالي') || t.includes('/') || t.includes('$') || t.includes('ل.س') || t.includes('تعديل') || t.includes('منخفض')) return false;
      if (/^[+-]?\d+(\s*[+-])?$/.test(t)) return false;
      return /\d/.test(t);
    });
    for (const n of nodes) {
      const val = toNum(n.textContent);
      if (val !== null && val >= 0) return val;
    }
    return null;
  }

  function readUnitPriceFromCard(card) {
    const nodes = Array.from(card.querySelectorAll('div, span, strong, b, p')).filter(el => {
      if (el.children.length > 0) return false;
      const t = (el.textContent || '').trim();
      return t.includes('/') && (t.includes('$') || t.includes('ل.س'));
    });
    for (const n of nodes) {
      const val = toNum(n.textContent);
      if (val !== null && val >= 0) return val;
    }
    return null;
  }

  function fixInventoryTotalsClean() {
    const cards = Array.from(document.querySelectorAll('div')).filter(el => {
      const t = el.textContent || '';
      return t.includes('الإجمالي:') && (t.includes('$') || t.includes('ل.س')) && t.includes('تعديل') && el.children.length > 1 && t.length < 600;
    });

    cards.forEach(card => {
      const totalEls = Array.from(card.querySelectorAll('div, span, strong, b, p')).filter(el =>
        el.children.length === 0 && (el.textContent || '').includes('الإجمالي:')
      );
      if (!totalEls.length) return;

      const matched = findCardTitle(card);
      const isSyp = matched
        ? (String(matched.currency || '').toUpperCase() === 'SYP' || (card.textContent || '').includes('ل.س'))
        : (card.textContent || '').includes('ل.س');

      let qty = null;
      let price = null;

      if (matched) {
        qty = toNum(matched.qty);
        price = toNum(matched.unitPrice ?? matched.price);
      }

      if (qty === null) qty = readQtyFromCard(card);
      if (price === null) price = readUnitPriceFromCard(card);

      if (qty === null || price === null) return;

      const calc = Math.round(qty * price * 100) / 100;
      const formatted = isSyp
        ? `الإجمالي: ${calc.toLocaleString('en-US')} ل.س`
        : `الإجمالي: ${calc}$`;

      totalEls.forEach(el => {
        if ((el.textContent || '').trim() !== formatted) {
          el.textContent = formatted;
        }
      });
    });
  }

  setInterval(fixInventoryTotalsClean, 2500);
  setTimeout(fixInventoryTotalsClean, 300);
})();

/* === كشف المشتريات اليومي والموردين (مرتب حسب التاريخ والمورد مع بحث وفلترة وحذف) === */
(function () {
  'use strict';

  function getDb() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.purchases)) return d;
    }
    if (window.db && Array.isArray(window.db.purchases)) {
      return window.db;
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const raw = localStorage.getItem(k);
        if (!raw || !raw.includes('"purchases"')) continue;
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.purchases)) {
          parsed._storageKey = k;
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveDb(db) {
    if (!db) return;
    try {
      if (window.LAITH_CORE && typeof window.LAITH_CORE.saveDb === 'function') {
        window.LAITH_CORE.saveDb();
      } else if (typeof window.saveDb === 'function') {
        window.saveDb();
      }
      if (window.LAITH_CORE && typeof window.LAITH_CORE.render === 'function') {
        window.LAITH_CORE.render();
      } else if (typeof window.render === 'function') {
        window.render();
      }
    } catch (_) {}
  }

  function adjustInventory(db, pur, deltaQty) {
    if (!db || !Array.isArray(db.inventory) || !pur || !deltaQty) return;
    const targetName = String(pur.matName || pur.name || '').trim();
    const mat = db.inventory.find(m =>
      (pur.matId && m && m.id === pur.matId) ||
      (targetName && m && String(m.name || '').trim() === targetName)
    );
    if (!mat) return;
    mat.qty = Math.max(0, Number(((Number(mat.qty || 0) + deltaQty)).toFixed(4)));
  }

  function getPurchaseTotal(p) {
    if (typeof p.total === 'number' && !isNaN(p.total)) return p.total;
    const q = Number(p.qty || 0);
    const u = Number(p.unitPrice ?? p.price ?? 0);
    return Number((q * u).toFixed(2));
  }

  function formatAmt(num, cur) {
    const v = Math.round((Number(num) || 0) * 100) / 100;
    return cur === 'SYP' ? `${v.toLocaleString('en-US')} ل.س` : `$${v.toLocaleString('en-US')}`;
  }

  function openPurchasesStatementModal() {
    const db = getDb();
    const purchases = (db && Array.isArray(db.purchases)) ? db.purchases : [];

    const old = document.getElementById('laithPurStatementModal');
    if (old) old.remove();

    const uniqueSuppliers = Array.from(new Set(
      purchases.map(p => String(p.supplier || p.vendor || '').trim()).filter(Boolean)
    ));

    const ov = document.createElement('div');
    ov.id = 'laithPurStatementModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(2,6,23,0.9);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    ov.innerHTML = `
      <div style="width:100%;max-width:780px;max-height:90vh;overflow-y:auto;background:#0b1220;border:1.5px solid #38bdf8;border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#38bdf8;font-size:16px;">📋 كشف المشتريات — التاريخ والمورد</h3>
          <button id="lpsClose" type="button" style="width:32px;height:32px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:12px;">
          <input id="lpsSearch" type="text" placeholder="بحث بالمادة أو رقم الفاتورة..." style="padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;font-family:inherit;font-size:12px;" />
          <select id="lpsSupplier" style="padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fbbf24;font-size:12px;">
            <option value="">كل الموردين</option>
            ${uniqueSuppliers.map(s => `<option value="${s.replace(/"/g, '&quot;')}">${s}</option>`).join('')}
          </select>
          <input id="lpsDate" type="date" style="padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;font-size:12px;" />
        </div>

        <div id="lpsSummary" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;font-size:12px;"></div>
        <div id="lpsContent" style="display:flex;flex-direction:column;gap:12px;"></div>
      </div>
    `;

    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#lpsClose').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });

    function renderStatement() {
      const q = (ov.querySelector('#lpsSearch').value || '').trim().toLowerCase();
      const supFilter = (ov.querySelector('#lpsSupplier').value || '').trim();
      const dateFilter = (ov.querySelector('#lpsDate').value || '').trim();

      const filtered = purchases.filter(p => {
        if (!p) return false;
        const sup = String(p.supplier || p.vendor || '').trim();
        const dt = String(p.date || '').trim();
        const mat = String(p.matName || p.name || '').toLowerCase();
        const id = String(p.id || '').toLowerCase();

        if (supFilter && sup !== supFilter) return false;
        if (dateFilter && !dt.startsWith(dateFilter)) return false;
        if (q && !mat.includes(q) && !id.includes(q) && !sup.toLowerCase().includes(q)) return false;
        return true;
      });

      let sumUsd = 0, sumSyp = 0;
      filtered.forEach(p => {
        const tot = getPurchaseTotal(p);
        if (p.currency === 'SYP') sumSyp += tot; else sumUsd += tot;
      });

      ov.querySelector('#lpsSummary').innerHTML = `
        <div style="flex:1;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #334155;">عدد الفواتير: <strong style="color:#38bdf8;">${filtered.length}</strong></div>
        <div style="flex:1;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #f59e0b;">الإجمالي ($): <strong style="color:#fbbf24;">${formatAmt(sumUsd, 'USD')}</strong></div>
        <div style="flex:1;padding:8px 10px;border-radius:10px;background:#020617;border:1px solid #10b981;">الإجمالي (ل.س): <strong style="color:#34d399;">${formatAmt(sumSyp, 'SYP')}</strong></div>
      `;

      const groups = {};
      filtered.forEach(p => {
        const dt = String(p.date || 'بدون تاريخ').trim();
        if (!groups[dt]) groups[dt] = [];
        groups[dt].push(p);
      });

      const sortedDates = Object.keys(groups).sort((a, b) => b.localeCompare(a));
      const box = ov.querySelector('#lpsContent');

      if (!sortedDates.length) {
        box.innerHTML = `<div style="padding:18px;text-align:center;color:#94a3b8;background:#020617;border-radius:10px;border:1px solid #1e293b;">لا توجد فواتير مطابقة للبحث أو الفلترة.</div>`;
        return;
      }

      box.innerHTML = sortedDates.map(dt => {
        const items = groups[dt];
        let dayUsd = 0, daySyp = 0;
        items.forEach(x => {
          const t = getPurchaseTotal(x);
          if (x.currency === 'SYP') daySyp += t; else dayUsd += t;
        });

        return `
          <div style="border:1px solid #1e293b;border-radius:12px;background:#020617;overflow:hidden;">
            <div style="padding:8px 12px;background:#0f172a;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;border-bottom:1px solid #1e293b;">
              <strong style="color:#fbbf24;font-size:13px;">📅 التاريخ: ${dt}</strong>
              <span style="font-size:11px;color:#cbd5e1;">
                مجموع اليوم: <strong style="color:#fbbf24;">${formatAmt(dayUsd, 'USD')}</strong>
                ${daySyp > 0 ? ` | <strong style="color:#34d399;">${formatAmt(daySyp, 'SYP')}</strong>` : ''}
              </span>
            </div>
            <div style="overflow-x:auto;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;text-align:right;min-width:540px;">
                <thead>
                  <tr style="color:#94a3b8;border-bottom:1px solid #1e293b;">
                    <th style="padding:7px 10px;">الفاتورة</th>
                    <th style="padding:7px 10px;">المورد</th>
                    <th style="padding:7px 10px;">المادة</th>
                    <th style="padding:7px 10px;">الكمية</th>
                    <th style="padding:7px 10px;">الإجمالي</th>
                    <th style="padding:7px 10px;text-align:center;">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  ${items.map(p => {
                    const supLabel = String(p.supplier || p.vendor || '').trim() || 'غير محدد';
                    const cur = p.currency === 'SYP' ? 'SYP' : 'USD';
                    return `
                      <tr style="border-bottom:1px solid #1e293b;">
                        <td style="padding:7px 10px;color:#38bdf8;font-weight:bold;">#${p.id}</td>
                        <td style="padding:7px 10px;color:#fbbf24;font-weight:bold;">${supLabel}</td>
                        <td style="padding:7px 10px;color:#f8fafc;">${p.matName || p.name || '-'}</td>
                        <td style="padding:7px 10px;color:#cbd5e1;">${p.qty || 0} ${p.unit || ''}</td>
                        <td style="padding:7px 10px;color:#34d399;font-weight:bold;">${formatAmt(getPurchaseTotal(p), cur)}</td>
                        <td style="padding:7px 10px;text-align:center;">
                          <button type="button" data-del-pur-id="${String(p.id)}" style="padding:3px 8px;border-radius:6px;border:1px solid #ef4444;background:#450a0a;color:#fecaca;cursor:pointer;font-size:11px;">حذف</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }).join('');

      box.querySelectorAll('[data-del-pur-id]').forEach(btn => {
        btn.onclick = () => {
          const targetId = btn.dataset.delPurId;
          const idx = purchases.findIndex(x => String(x.id) === String(targetId));
          if (idx < 0) return;
          const pur = purchases[idx];
          if (!window.confirm(`حذف الفاتورة #${pur.id} (${pur.matName || ''}) وتحديث رصيد المستودع؟`)) return;
          adjustInventory(db, pur, -Number(pur.qty || 0));
          purchases.splice(idx, 1);
          saveDb(db);
          renderStatement();
        };
      });
    }

    ov.querySelector('#lpsSearch').oninput = renderStatement;
    ov.querySelector('#lpsSupplier').onchange = renderStatement;
    ov.querySelector('#lpsDate').onchange = renderStatement;
    renderStatement();
  }

  function mountStatementButton() {
    const grid = document.getElementById('purchasesHistoryGrid');
    if (!grid || !grid.parentElement) return;
    if (document.getElementById('laithPurStatementBtn')) return;

    const btn = document.createElement('button');
    btn.id = 'laithPurStatementBtn';
    btn.type = 'button';
    btn.className = 'btn btn-sm btn-sky';
    btn.textContent = '📋 كشف التاريخ والمورد';
    btn.style.cssText = 'margin-bottom:10px;font-weight:bold;cursor:pointer;';
    btn.onclick = openPurchasesStatementModal;

    grid.parentElement.insertBefore(btn, grid);
  }

  setInterval(mountStatementButton, 2500);
  setTimeout(mountStatementButton, 300);
})();

/* === فتح نافذة التثبيت المنظمة عند ضغط زر "إضافة للمستودع وتثبيت الفاتورة" (مع قائمة مواد المستودع + منع التكرار) === */
(function () {
  'use strict';

  const DEPTS = ['نجارة الطقومة', 'نجارة الغرف', 'قسم التنجيد', 'إكسسوارات', 'عام'];

  function findDb() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.purchases)) return d;
    }
    if (window.db && Array.isArray(window.db.purchases)) return window.db;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const raw = localStorage.getItem(k);
        if (!raw || !raw.includes('"purchases"')) continue;
        const p = JSON.parse(raw);
        if (p && Array.isArray(p.purchases)) {
          p._storageKey = k;
          return p;
        }
      }
    } catch (_) {}
    return null;
  }

  function saveDb(db) {
    if (!db) return;
    try {
      if (window.LAITH_CORE && typeof window.LAITH_CORE.saveDb === 'function') {
        window.LAITH_CORE.saveDb();
      } else if (typeof window.saveDb === 'function') {
        window.saveDb();
      }
      if (window.LAITH_CORE && typeof window.LAITH_CORE.render === 'function') {
        window.LAITH_CORE.render();
      } else if (typeof window.render === 'function') {
        window.render();
      }
    } catch (_) {}
  }

  function todayIso() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function nextPurchaseId(db) {
    const list = (db && Array.isArray(db.purchases)) ? db.purchases : [];
    let maxNum = 100;
    list.forEach(p => {
      const m = String((p && p.id) || '').match(/(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    return `P-${maxNum + 1}`;
  }

  function scrapePurchaseFormValues(btn) {
    const container = btn.closest('div, section, form') || document.body;
    const scope = container.parentElement && container.parentElement.innerHTML.length < 15000 ? container.parentElement : container;

    const selects = Array.from(scope.querySelectorAll('select'));
    const inputs = Array.from(scope.querySelectorAll('input'));

    let matName = '';
    let currency = 'USD';
    selects.forEach(sel => {
      const txt = (sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : sel.value || '').trim();
      if (txt.includes('ل.س') || txt.includes('SYP')) {
        currency = 'SYP';
      } else if (txt.includes('$') || txt.includes('USD')) {
        currency = 'USD';
      } else if (txt && !matName) {
        matName = txt.replace(/\s*\([^)]*\)\s*$/, '').trim();
      }
    });

    let qty = '';
    let unitPrice = '';
    let supplier = '';
    let date = todayIso();

    inputs.forEach(inp => {
      const ph = (inp.placeholder || '').trim();
      const val = (inp.value || '').trim();
      if (inp.type === 'date') {
        if (val) date = val;
      } else if (inp.type === 'number' || ph.includes('العدد') || ph.includes('الكمية') || ph.includes('0.00')) {
        if (!qty && val) qty = val;
        else if (!unitPrice && val) unitPrice = val;
      } else if (ph.includes('مورد') || ph.includes('المورد')) {
        supplier = val;
      } else if (inp.type === 'text' && val && !matName) {
        matName = val;
      }
    });

    return { matName, qty, unitPrice, currency, supplier, date };
  }

  function openConfirmStructuredModal(prefill) {
    const db = findDb();
    if (!db) return;
    if (!Array.isArray(db.inventory)) db.inventory = [];

    const old = document.getElementById('laithStructuredPurchaseModal');
    if (old) old.remove();

    const matchedMat = db.inventory.find(m => m && String(m.name || '').trim() === prefill.matName);
    const initUnit = matchedMat && matchedMat.unit ? matchedMat.unit : 'لوح';
    const initDepts = matchedMat
      ? (Array.isArray(matchedMat.depts) ? matchedMat.depts : (matchedMat.dept ? [matchedMat.dept] : []))
      : [];

    const invOptionsHtml = db.inventory
      .filter(m => m && m.name)
      .map(m => {
        const name = String(m.name).trim();
        const q = Number(m.qty || 0);
        const u = m.unit || '';
        const label = `${name} (${q}${u ? ' ' + u : ''})`;
        const selected = name === prefill.matName ? 'selected' : '';
        return `<option value="${name.replace(/"/g, '&quot;')}" ${selected}>${label}</option>`;
      })
      .join('');

    const hasMatchedInList = Boolean(matchedMat);

    const ov = document.createElement('div');
    ov.id = 'laithStructuredPurchaseModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(2,6,23,0.9);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    ov.innerHTML = `
      <div style="width:100%;max-width:620px;max-height:92vh;overflow-y:auto;background:#090d16;border:2px solid #f59e0b;border-radius:18px;padding:18px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:10px;">
          <strong style="color:#fbbf24;font-size:16px;">تثبيت الفاتورة وتغذية المستودع</strong>
          <button id="lspClose" type="button" style="width:32px;height:32px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">
          <div>
            <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">اسم المادة *</label>
            <select id="lspSelectMat" style="width:100%;padding:9px;border-radius:10px;border:1px solid #f59e0b;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;">
              ${invOptionsHtml}
              <option value="__NEW__" ${!hasMatchedInList ? 'selected' : ''}>+ مادة جديدة (إدخال يدوي)</option>
            </select>
            <input id="lspCustomName" type="text" value="${!hasMatchedInList ? (prefill.matName || '').replace(/"/g, '&quot;') : ''}" placeholder="اكتب اسم المادة الجديدة..." style="display:${!hasMatchedInList ? 'block' : 'none'};width:100%;margin-top:6px;padding:8px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;" />
          </div>
          <div>
            <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">وحدة القياس *</label>
            <input id="lspUnit" type="text" value="${initUnit.replace(/"/g, '&quot;')}" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;" />
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;margin-bottom:12px;">
          <div style="border:1.5px solid #f59e0b;border-radius:14px;padding:10px;background:#060911;">
            <div style="font-size:13px;font-weight:bold;color:#f8fafc;margin-bottom:4px;">أقسام المادة (اختر قسم واحد أو أكثر):</div>
            <div id="lspDeptSummary" style="font-size:11px;color:#38bdf8;font-weight:bold;margin-bottom:8px;"></div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${DEPTS.map(d => {
                const chk = initDepts.includes(d);
                return `
                  <label style="display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:9px;border:1px solid ${chk ? '#f59e0b' : 'rgba(148,163,184,0.3)'};background:${chk ? 'rgba(245,158,11,0.12)' : '#0f172a'};cursor:pointer;font-size:12px;font-weight:bold;">
                    <span>${d}</span>
                    <input type="checkbox" data-lsp-dept="${d}" ${chk ? 'checked' : ''} style="width:16px;height:16px;accent-color:#f59e0b;cursor:pointer;" />
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:10px;">
            <div>
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">الكمية المشتراة *</label>
              <input id="lspQty" type="number" step="any" value="${prefill.qty || ''}" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </div>
            <div>
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">اسم المورد *</label>
              <input id="lspSupplier" type="text" value="${(prefill.supplier || '').replace(/"/g, '&quot;')}" placeholder="اسم المورد" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;" />
            </div>
            <div>
              <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">التاريخ</label>
              <input id="lspDate" type="date" value="${prefill.date || todayIso()}" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 110px 1fr;gap:10px;align-items:end;margin-bottom:14px;">
          <div>
            <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">سعر الوحدة *</label>
            <input id="lspPrice" type="number" step="any" value="${prefill.unitPrice || ''}" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
          </div>
          <div>
            <label style="display:block;font-size:12px;color:#cbd5e1;margin-bottom:5px;">العملة</label>
            <select id="lspCur" style="width:100%;padding:9px;border-radius:10px;border:1px solid #334155;background:#020617;color:#fff;">
              <option value="USD" ${prefill.currency !== 'SYP' ? 'selected' : ''}>$ USD</option>
              <option value="SYP" ${prefill.currency === 'SYP' ? 'selected' : ''}>ل.س</option>
            </select>
          </div>
          <div style="padding:9px 10px;border-radius:10px;background:#020617;border:1px solid #10b981;text-align:center;">
            <div style="font-size:11px;color:#94a3b8;">الإجمالي</div>
            <strong id="lspCalcTotal" style="color:#34d399;font-size:14px;">$0</strong>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;gap:10px;">
          <button id="lspCancel" type="button" style="padding:10px 16px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;">إلغاء</button>
          <button id="lspSave" type="button" style="flex:1;padding:10px 16px;border-radius:10px;border:none;background:#f59e0b;color:#020617;font-weight:bold;font-size:14px;cursor:pointer;">✓ إضافة للمستودع وتثبيت الفاتورة</button>
        </div>
      </div>
    `;

    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('#lspClose').onclick = close;
    ov.querySelector('#lspCancel').onclick = close;
    ov.addEventListener('click', e => { if (e.target === ov) close(); });

    function getChosenDepts() {
      return Array.from(ov.querySelectorAll('input[type="checkbox"][data-lsp-dept]'))
        .filter(cb => cb.checked)
        .map(cb => cb.dataset.lspDept);
    }

    function refreshDeptUi() {
      const chosen = getChosenDepts();
      ov.querySelector('#lspDeptSummary').textContent = chosen.length ? `المحدد: ${chosen.join('، ')}` : 'المحدد: لا يوجد';
      ov.querySelectorAll('input[type="checkbox"][data-lsp-dept]').forEach(cb => {
        const lbl = cb.closest('label');
        if (!lbl) return;
        lbl.style.borderColor = cb.checked ? '#f59e0b' : 'rgba(148,163,184,0.3)';
        lbl.style.background = cb.checked ? 'rgba(245,158,11,0.12)' : '#0f172a';
      });
    }

    function refreshTotalUi() {
      const q = Number(ov.querySelector('#lspQty').value || 0);
      const u = Number(ov.querySelector('#lspPrice').value || 0);
      const cur = ov.querySelector('#lspCur').value;
      const tot = Math.round(q * u * 100) / 100;
      ov.querySelector('#lspCalcTotal').textContent = cur === 'SYP' ? `${tot.toLocaleString('en-US')} ل.س` : `$${tot}`;
    }

    const selMat = ov.querySelector('#lspSelectMat');
    const customInp = ov.querySelector('#lspCustomName');

    selMat.addEventListener('change', () => {
      const val = selMat.value;
      if (val === '__NEW__') {
        customInp.style.display = 'block';
        customInp.focus();
        return;
      }
      customInp.style.display = 'none';
      const found = db.inventory.find(m => m && String(m.name || '').trim() === val);
      if (found) {
        if (found.unit) ov.querySelector('#lspUnit').value = found.unit;
        if (found.unitPrice !== undefined) ov.querySelector('#lspPrice').value = found.unitPrice;
        if (found.currency) ov.querySelector('#lspCur').value = found.currency;
        const fDepts = Array.isArray(found.depts) ? found.depts : (found.dept ? [found.dept] : []);
        ov.querySelectorAll('input[type="checkbox"][data-lsp-dept]').forEach(cb => {
          cb.checked = fDepts.includes(cb.dataset.lspDept);
        });
        refreshDeptUi();
        refreshTotalUi();
      }
    });

    ov.querySelectorAll('input[type="checkbox"][data-lsp-dept]').forEach(cb => cb.addEventListener('change', refreshDeptUi));
    ov.querySelector('#lspQty').addEventListener('input', refreshTotalUi);
    ov.querySelector('#lspPrice').addEventListener('input', refreshTotalUi);
    ov.querySelector('#lspCur').addEventListener('change', refreshTotalUi);
    refreshDeptUi();
    refreshTotalUi();

    ov.querySelector('#lspSave').onclick = () => {
      const selectedVal = selMat.value;
      let matName = selectedVal === '__NEW__'
        ? (customInp.value || '').trim()
        : String(selectedVal || '').trim();
      const unit = (ov.querySelector('#lspUnit').value || '').trim() || 'قطعة';
      const qty = Number(ov.querySelector('#lspQty').value || 0);
      const unitPrice = Number(ov.querySelector('#lspPrice').value || 0);
      const currency = ov.querySelector('#lspCur').value === 'SYP' ? 'SYP' : 'USD';
      const supplier = (ov.querySelector('#lspSupplier').value || '').trim();
      const date = ov.querySelector('#lspDate').value || todayIso();
      const depts = getChosenDepts();

      if (!matName || qty <= 0) {
        window.alert('يرجى اختيار أو إدخال اسم المادة وكمية صحيحة أكبر من 0.');
        return;
      }

      const normalizeMatName = (s) => String(s || '')
        .toLowerCase()
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, '')
        .trim();

      let mat = db.inventory.find(m => m && String(m.name || '').trim() === matName);

      if (!mat && selectedVal === '__NEW__') {
        const targetNorm = normalizeMatName(matName);
        const similar = db.inventory.find(m => {
          if (!m || !m.name) return false;
          const mNorm = normalizeMatName(m.name);
          return mNorm === targetNorm ||
                 (targetNorm.length >= 4 && (mNorm.includes(targetNorm) || targetNorm.includes(mNorm)));
        });

        if (similar) {
          const useExisting = window.confirm(
            `⚠️ تنبيه: المادة "${similar.name}" موجودة أصلاً بالمستودع (الرصيد الحالي: ${similar.qty || 0} ${similar.unit || ''}).\n\n` +
            `• اضغط "موافق" لإضافة الكمية الجديدة على رصيدها بدون تكرار.\n` +
            `• اضغط "إلغاء" إذا كنت متأكداً إنك بدك تنشئ مادة جديدة منفصلة.`
          );
          if (useExisting) {
            mat = similar;
            matName = similar.name;
          }
        }
      }

      const primaryDept = depts[0] || 'عام';
      const finalDepts = depts.length ? depts : ['عام'];

      if (!mat) {
        mat = {
          id: 'MAT-' + Date.now().toString(36),
          name: matName,
          unit,
          qty: 0,
          unitPrice,
          currency,
          depts: finalDepts,
          dept: primaryDept,
          departments: finalDepts,
          department: primaryDept,
          section: primaryDept,
          sections: finalDepts,
          category: primaryDept,
          categories: finalDepts
        };
        db.inventory.push(mat);
      } else {
        mat.unit = unit || mat.unit;
        mat.unitPrice = unitPrice;
        mat.currency = currency;
        if (depts.length) {
          mat.depts = finalDepts;
          mat.dept = primaryDept;
          mat.departments = finalDepts;
          mat.department = primaryDept;
          mat.section = primaryDept;
          mat.sections = finalDepts;
          mat.category = primaryDept;
          mat.categories = finalDepts;
        }
      }

      mat.qty = Number(((Number(mat.qty || 0) + qty)).toFixed(4));
      const total = Number((qty * unitPrice).toFixed(2));
      const pId = nextPurchaseId(db);

      db.purchases.unshift({
        id: pId,
        matId: mat.id,
        matName,
        unit,
        qty,
        unitPrice,
        currency,
        total,
        supplier,
        date,
        depts: finalDepts,
        dept: primaryDept,
        departments: finalDepts,
        department: primaryDept,
        section: primaryDept,
        sections: finalDepts,
        category: primaryDept,
        categories: finalDepts
      });

      saveDb(db);
      close();
    };
  }

  document.addEventListener('click', e => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn || btn.id === 'lspSave') return;
    const label = (btn.textContent || '').trim();
    if (label.includes('إضافة للمستودع وتثبيت الفاتورة')) {
      e.preventDefault();
      e.stopPropagation();
      const prefill = scrapePurchaseFormValues(btn);
      openConfirmStructuredModal(prefill);
    }
  }, true);
})();

/* === حفظ احتياطي تلقائي مستمر للبيانات عند أي تغيير (مع منع حفظ لقطة فارغة) === */
(function () {
  'use strict';

  const AUTO_SNAP_KEY = 'laith_auto_snapshot_v1';
  let lastSerialized = '';

  function grabCurrentDb() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && typeof d === 'object') return d;
    }
    if (window.db && typeof window.db === 'object') {
      return window.db;
    }
    return null;
  }

  function takeSnapshot() {
    const db = grabCurrentDb();
    if (!db) return;
    try {
      const hasData = (Array.isArray(db.orders) && db.orders.length > 0) ||
                      (Array.isArray(db.purchases) && db.purchases.length > 0);
      if (!hasData) return;

      const clone = Object.assign({}, db);
      delete clone._storageKey;
      const serialized = JSON.stringify(clone);
      if (!serialized || serialized === '{}' || serialized === lastSerialized) return;
      lastSerialized = serialized;
      localStorage.setItem(AUTO_SNAP_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        data: clone
      }));
    } catch (_) {}
  }

  setInterval(takeSnapshot, 3000);
  setTimeout(takeSnapshot, 1000);
})();
