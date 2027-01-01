/* === شريط إدارة المستودع المستقل (مربوط مباشرة بـ db.inventory + دقة 100% + تحويل فوري حسب سعر الصرف) === */
(function () {
  'use strict';

  const ITEM_DEPTS_KEY = 'laith_item_departments_map';
  const FILTER_DEPTS = ['الكل', 'نجارة الطقومة', 'نجارة الغرف', 'قسم التنجيد', 'إكسسوارات', 'عام'];
  let activeDeptFilter = 'الكل';

  function loadDeptMap() {
    try {
      const m = JSON.parse(localStorage.getItem(ITEM_DEPTS_KEY) || '{}');
      return m && typeof m === 'object' ? m : {};
    } catch (_) { return {}; }
  }

  function getCoreDb() {
    if (window.LAITH_CORE && typeof window.LAITH_CORE.getDb === 'function') {
      const d = window.LAITH_CORE.getDb();
      if (d && Array.isArray(d.inventory)) return d;
    }
    if (window.db && Array.isArray(window.db.inventory)) return window.db;
    return null;
  }

  function getDisplayCurrencyInfo() {
    const db = getCoreDb();
    const cur = (db && db.admin && db.admin.currency === 'SYP') ? 'SYP' : 'USD';
    const fxRate = Math.max(1, Number((db && db.admin && db.admin.fxRate) || 15000));
    return { cur, fxRate };
  }

  function convertToDisplay(usdAmount) {
    const { cur, fxRate } = getDisplayCurrencyInfo();
    const val = Number(usdAmount || 0);
    if (cur === 'SYP') return { value: Math.round(val * fxRate), cur: 'SYP' };
    return { value: Math.round(val * 100) / 100, cur: 'USD' };
  }

  function formatMoney(usdAmount, forceCur) {
    if (forceCur === 'SYP') {
      const v = Math.round(Number(usdAmount) || 0);
      return `${v.toLocaleString('en-US')} ل.س`;
    }
    if (forceCur === 'USD') {
      const v = Math.round((Number(usdAmount) || 0) * 100) / 100;
      return `$${v.toLocaleString('en-US')}`;
    }
    const conv = convertToDisplay(usdAmount);
    return conv.cur === 'SYP'
      ? `${conv.value.toLocaleString('en-US')} ل.س`
      : `$${conv.value.toLocaleString('en-US')}`;
  }

  // إرجاع سعر الوحدة بالدولار بدقة من قاعدة البيانات
  function getItemUnitPriceUsd(item) {
    const rawPrice = Number(item.unitPrice ?? item.price ?? 0);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) return 0;
    const { fxRate } = getDisplayCurrencyInfo();
    const itemCur = String(item.currency || 'USD').toUpperCase();
    // إذا كانت المادة مسجلة أساساً بالسوري نحوّلها للدولار أولاً ليتم توحيد كل الحسابات على الدولار
    if (itemCur === 'SYP') return rawPrice / fxRate;
    return rawPrice;
  }

  function findMaterialCards() {
    const grid = document.getElementById('mfgInventoryGrid');
    if (grid) {
      return Array.from(grid.children).filter(el => el && el.nodeType === 1);
    }
    const editBtns = Array.from(document.querySelectorAll('button')).filter(b =>
      (b.textContent || '').trim().includes('تعديل')
    );
    const cards = [];
    const seen = new Set();
    editBtns.forEach(btn => {
      let cur = btn.parentElement;
      for (let i = 0; i < 6 && cur; i++) {
        const txt = (cur.textContent || '').replace(/\s+/g, ' ').trim();
        const hasPrice = txt.includes('$') || txt.includes('ل.س');
        const hasUnit = /(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/.test(txt);
        if (hasPrice && hasUnit && txt.length < 360 && !seen.has(cur)) {
          seen.add(cur);
          cards.push(cur);
          break;
        }
        cur = cur.parentElement;
      }
    });
    return cards;
  }

  function resolveItemFromCard(card, dbInv, deptMap) {
    const editBtn = card.querySelector('[data-edit-mat]');
    const matId = editBtn ? editBtn.getAttribute('data-edit-mat') : '';
    let matched = matId ? dbInv.find(m => m && m.id === matId) : null;

    const cardText = (card.innerText || card.textContent || '').trim();
    if (!matched) {
      matched = dbInv.find(m => m && m.name && cardText.includes(String(m.name).trim()));
    }

    if (matched) {
      const name = String(matched.name || 'مادة').trim();
      const qty = Number(matched.qty || 0);
      const unit = String(matched.unit || 'قطعة').trim();
      const priceUsd = getItemUnitPriceUsd(matched);
      const totalUsd = Number((qty * priceUsd).toFixed(4));
      const savedDepts = Array.isArray(deptMap[name]) ? deptMap[name] : [];
      const itemDepts = Array.isArray(matched.depts) ? matched.depts : (matched.dept ? [matched.dept] : []);
      const depts = savedDepts.length ? savedDepts : (itemDepts.length ? itemDepts : ['عام']);
      const isLow = qty <= 5;
      return { card, id: matched.id, name, qty, unit, priceUsd, totalUsd, depts, isLow };
    }

    return null;
  }

  function buildAllItemsFromDb(deptMap) {
    const db = getCoreDb();
    if (!db || !Array.isArray(db.inventory)) return [];
    return db.inventory
      .filter(m => m && m.name)
      .map(m => {
        const name = String(m.name || 'مادة').trim();
        const qty = Number(m.qty || 0);
        const unit = String(m.unit || 'قطعة').trim();
        const priceUsd = getItemUnitPriceUsd(m);
        const totalUsd = Number((qty * priceUsd).toFixed(4));
        const savedDepts = Array.isArray(deptMap[name]) ? deptMap[name] : [];
        const itemDepts = Array.isArray(m.depts) ? m.depts : (m.dept ? [m.dept] : []);
        const depts = savedDepts.length ? savedDepts : (itemDepts.length ? itemDepts : ['عام']);
        const isLow = qty <= 5;
        return { id: m.id, name, qty, unit, priceUsd, totalUsd, depts, isLow };
      });
  }

  function findHeadingAnchor() {
    return Array.from(document.querySelectorAll('h1,h2,h3,h4,div,p,span')).find(el => {
      const t = (el.textContent || '').trim();
      return t.includes('جرد مستودع بضاعة للتصنيع') && el.children.length <= 2 && t.length < 60;
    });
  }

  function openTotalModal(allItems) {
    const old = document.getElementById('wbTotalModal');
    if (old) old.remove();

    const { cur, fxRate } = getDisplayCurrencyInfo();
    let totalUsd = 0;
    allItems.forEach(i => { totalUsd += Number(i.totalUsd || 0); });
    const totalSyp = Math.round(totalUsd * fxRate);

    const ov = document.createElement('div');
    ov.id = 'wbTotalModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;';
    ov.innerHTML = `
      <div style="width:100%;max-width:420px;background:#0b1220;border:1.5px solid #10b981;border-radius:16px;padding:18px;color:#f8fafc;text-align:center;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#34d399;font-size:16px;">💰 رصيد المستودع الكامل (الكل)</h3>
          <button id="wbTmClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>
        <div style="padding:14px;border-radius:12px;background:#020617;border:1px solid #10b981;margin-bottom:10px;">
          <div style="font-size:12px;color:#94a3b8;">الإجمالي بالدولار ($)</div>
          <div style="font-size:24px;font-weight:bold;color:#34d399;">${formatMoney(totalUsd, 'USD')}</div>
        </div>
        <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #38bdf8;margin-bottom:10px;">
          <div style="font-size:12px;color:#94a3b8;">الإجمالي بالليرة السورية (1$ = ${fxRate.toLocaleString('en-US')} ل.س)</div>
          <div style="font-size:20px;font-weight:bold;color:#38bdf8;">${formatMoney(totalSyp, 'SYP')}</div>
        </div>
        <div style="font-size:13px;color:#fbbf24;font-weight:bold;">عدد الأصناف الكلي: ${allItems.length} صنف</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:6px;">العملة الحالية بالنظام: ${cur === 'SYP' ? 'ليرة سورية (ل.س)' : 'دولار ($ USD)'}</div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('wbTmClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  }

  function openReport(items, label, countsOnly) {
    const old = document.getElementById('wbReportModal');
    if (old) old.remove();

    let totalUsd = 0;
    const byUnit = {};
    items.forEach(i => {
      totalUsd += Number(i.totalUsd || 0);
      byUnit[i.unit] = Number(((byUnit[i.unit] || 0) + (Number(i.qty) || 0)).toFixed(2));
    });

    const rows = items.map(i => countsOnly ? `
      <tr style="border-bottom:1px solid #1e293b;">
        <td style="padding:7px 6px;font-size:12px;color:#f8fafc;">${i.name}</td>
        <td style="padding:7px 6px;font-size:11px;color:#cbd5e1;">${i.depts.join(' + ')}</td>
        <td style="padding:7px 6px;font-size:13px;font-weight:bold;color:#fbbf24;">${i.qty}</td>
        <td style="padding:7px 6px;font-size:12px;color:#94a3b8;">${i.unit}</td>
        <td style="padding:7px 6px;font-size:11px;font-weight:bold;color:${i.isLow ? '#f87171' : '#34d399'};">${i.isLow ? '⚠️ منخفض' : '✓ متوفر'}</td>
      </tr>` : `
      <tr style="border-bottom:1px solid #1e293b;">
        <td style="padding:7px 6px;font-size:12px;color:#f8fafc;">${i.name}${i.priceUsd <= 0 ? ' <span style="color:#f87171;font-size:10px;">(بدون سعر)</span>' : ''}<div style="font-size:10px;color:#94a3b8;">${i.depts.join(' + ')}</div></td>
        <td style="padding:7px 6px;font-size:12px;color:#cbd5e1;">${i.qty} ${i.unit}</td>
        <td style="padding:7px 6px;font-size:12px;color:#fbbf24;">${formatMoney(i.priceUsd)}</td>
        <td style="padding:7px 6px;font-size:12px;font-weight:bold;color:#34d399;">${formatMoney(i.totalUsd)}</td>
      </tr>`).join('');

    const waText = countsOnly
      ? [`🔢 *كشف مفصّل للأعداد (${label})*`, '────────────────────', ...Object.entries(byUnit).map(([u, t]) => `• إجمالي (${u}): *${t}*`), '────────────────────', ...items.map(i => `• ${i.name}: *${i.qty} ${i.unit}*`)].join('\n')
      : [`📦 *كشف المستودع الكامل (${label})*`, '────────────────────', ...items.map(i => `• ${i.name}: ${i.qty} ${i.unit} × ${formatMoney(i.priceUsd)} = *${formatMoney(i.totalUsd)}*`), '────────────────────', `💰 *الإجمالي:* *${formatMoney(totalUsd)}*`].join('\n');

    const ov = document.createElement('div');
    ov.id = 'wbReportModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;';
    ov.innerHTML = `
      <div style="width:100%;max-width:650px;max-height:88vh;overflow-y:auto;background:#0b1220;border:1.5px solid ${countsOnly ? '#38bdf8' : '#f59e0b'};border-radius:16px;padding:16px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:${countsOnly ? '#38bdf8' : '#fbbf24'};font-size:15px;">${countsOnly ? '🔢 كشف مفصّل للأعداد' : '📋 كشف كامل (مالي + أعداد)'} — ${label}</h3>
          <button id="wbRpClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>
        <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;text-align:right;"><tbody>${rows}</tbody></table></div>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px;padding-top:10px;border-top:1px solid #1e293b;">
          <div style="font-size:13px;font-weight:bold;color:#34d399;">${countsOnly ? `الأصناف: ${items.length}` : `الإجمالي: ${formatMoney(totalUsd)}`}</div>
          <div style="display:flex;gap:8px;">
            <button id="wbRpCopy" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;">📋 نسخ</button>
            <button id="wbRpWa" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 واتساب</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('wbRpClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.getElementById('wbRpCopy').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(waText).catch(() => {}); };
    document.getElementById('wbRpWa').onclick = () => { window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank'); };
  }

  function renderBar() {
    const db = getCoreDb();
    const cards = findMaterialCards();
    if (!cards.length || !db) return;

    const deptMap = loadDeptMap();
    const allDbItems = buildAllItemsFromDb(deptMap);
    const cardParsed = cards.map(c => resolveItemFromCard(c, db.inventory, deptMap)).filter(Boolean);

    cardParsed.forEach(item => {
      let badge = item.card.querySelector('.laith-item-total-badge');
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'laith-item-total-badge';
        badge.style.cssText = 'margin-top:6px;padding:4px 8px;border-radius:8px;background:#020617;border:1px solid #10b981;color:#34d399;font-size:11px;font-weight:bold;text-align:center;';
        item.card.appendChild(badge);
      }
      badge.textContent = item.priceUsd > 0 ? `الإجمالي: ${formatMoney(item.totalUsd)}` : 'الإجمالي: بدون سعر ⚠️';
      badge.style.borderColor = item.priceUsd > 0 ? '#10b981' : '#ef4444';
      badge.style.color = item.priceUsd > 0 ? '#34d399' : '#fca5a5';
    });

    let bar = document.getElementById('wbToolbar');
    if (!bar) {
      const anchor = findHeadingAnchor() || cards[0].parentElement;
      if (!anchor) return;

      bar = document.createElement('div');
      bar.id = 'wbToolbar';
      bar.style.cssText = 'display:block;width:100%;max-width:100%;margin:12px 0;padding:12px;border-radius:12px;background:#0b1220;border:2px solid #f59e0b;direction:rtl;box-sizing:border-box;position:relative;z-index:50;';
      bar.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <input id="wbSearch" type="text" placeholder="🔍 ابحث عن مادة..." style="flex:1;min-width:170px;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;font-family:inherit;font-size:13px;" />
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${FILTER_DEPTS.map(d => `<button type="button" data-wb-dept="${d}" style="padding:6px 10px;border-radius:8px;border:1px solid #334155;background:#111827;color:#e2e8f0;font-size:12px;font-weight:bold;cursor:pointer;">${d}</button>`).join('')}
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid #1e293b;padding-top:8px;">
          <button id="wbFullBtn" type="button" style="padding:8px 12px;border-radius:8px;border:none;background:#f59e0b;color:#020617;font-weight:bold;font-size:12px;cursor:pointer;">📋 كشف كامل (مالي + أعداد)</button>
          <button id="wbCountsBtn" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #38bdf8;background:#0f172a;color:#38bdf8;font-weight:bold;font-size:12px;cursor:pointer;">🔢 كشف مفصّل للأعداد</button>
          <button id="wbTotalBtn" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #10b981;background:#052e16;color:#34d399;font-weight:bold;font-size:12px;cursor:pointer;">💰 رصيد الكل</button>
        </div>`;

      anchor.insertAdjacentElement('afterend', bar);

      document.getElementById('wbSearch').addEventListener('input', renderBar);
      bar.querySelectorAll('[data-wb-dept]').forEach(btn => {
        btn.addEventListener('click', () => { activeDeptFilter = btn.dataset.wbDept; renderBar(); });
      });
    }

    bar.querySelectorAll('[data-wb-dept]').forEach(btn => {
      const act = btn.dataset.wbDept === activeDeptFilter;
      btn.style.background = act ? '#f59e0b' : '#111827';
      btn.style.color = act ? '#020617' : '#e2e8f0';
    });

    const q = (document.getElementById('wbSearch').value || '').trim().toLowerCase();
    const visible = [];
    cardParsed.forEach(item => {
      const ok = (!q || item.name.toLowerCase().includes(q)) && (activeDeptFilter === 'الكل' || item.depts.includes(activeDeptFilter));
      item.card.style.display = ok ? '' : 'none';
      if (ok) visible.push(item);
    });

    document.getElementById('wbFullBtn').onclick = () => openReport(visible, activeDeptFilter, false);
    document.getElementById('wbCountsBtn').onclick = () => openReport(visible, activeDeptFilter, true);
    document.getElementById('wbTotalBtn').onclick = () => openTotalModal(allDbItems);
  }

  document.addEventListener('click', () => setTimeout(renderBar, 250), true);
  setTimeout(renderBar, 400);
  setTimeout(renderBar, 1200);
})();
