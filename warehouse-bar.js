/* === شريط إدارة المستودع المستقل (تثبيت مباشر تحت العنوان - بحث + أقسام + كشف كامل + كشف أعداد + رصيد الكل) === */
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

  function toEnNum(str) {
    const cleaned = String(str || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/,/g, '');
    const m = cleaned.match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : 0;
  }

  function formatMoney(num, cur) {
    const rounded = Math.round((Number(num) || 0) * 100) / 100;
    return cur === 'SYP' ? `${rounded.toLocaleString('en-US')} ل.س` : `$${rounded.toLocaleString('en-US')}`;
  }

  function findMaterialCards() {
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

  function parseCardData(card, deptMap) {
    const text = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();
    const isSyp = text.includes('ل.س');
    const currency = isSyp ? 'SYP' : 'USD';

    let price = 0;
    const priceMatch = text.match(/(\$|ل\.س)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(\$|ل\.س)/);
    if (priceMatch) price = toEnNum(priceMatch[2] || priceMatch[3]);

    let qty = 0;
    let unit = 'قطعة';
    const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/);
    if (qtyMatch) {
      qty = toEnNum(qtyMatch[1]);
      unit = qtyMatch[2];
    }

    const lines = (card.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
    const name = lines.find(l =>
      !l.includes('تعديل') && !l.includes('$') && !l.includes('ل.س') &&
      !l.includes('منخفض') && !l.includes('الإجمالي:') &&
      !/^[-+1\s]+$/.test(l) &&
      !/^\d+(\.\d+)?\s*(طقم ألواح|قطعة|طقم|لوح|متر|علبة|كيلو|حبة|دف)/.test(l)
    ) || 'مادة';

    const savedDepts = Array.isArray(deptMap[name]) ? deptMap[name] : [];
    const textMatchedDepts = FILTER_DEPTS.slice(1).filter(d => text.includes(d));
    const depts = savedDepts.length ? savedDepts : (textMatchedDepts.length ? textMatchedDepts : ['عام']);
    const isLow = text.includes('منخفض') || qty <= 2;

    return { card, name, qty, unit, price, currency, total: qty * price, depts, isLow };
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
    let totalUsd = 0, totalSyp = 0;
    allItems.forEach(i => { if (i.currency === 'SYP') totalSyp += i.total; else totalUsd += i.total; });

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
        ${totalSyp > 0 ? `<div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #38bdf8;margin-bottom:10px;"><div style="font-size:12px;color:#94a3b8;">الإجمالي بالليرة (ل.س)</div><div style="font-size:20px;font-weight:bold;color:#38bdf8;">${formatMoney(totalSyp, 'SYP')}</div></div>` : ''}
        <div style="font-size:13px;color:#fbbf24;font-weight:bold;">عدد الأصناف الكلي: ${allItems.length} صنف</div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('wbTmClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  }

  function openReport(items, label, countsOnly) {
    const old = document.getElementById('wbReportModal');
    if (old) old.remove();

    let totalUsd = 0, totalSyp = 0;
    const byUnit = {};
    items.forEach(i => {
      if (i.currency === 'SYP') totalSyp += i.total; else totalUsd += i.total;
      byUnit[i.unit] = (byUnit[i.unit] || 0) + (Number(i.qty) || 0);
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
        <td style="padding:7px 6px;font-size:12px;color:#f8fafc;">${i.name}${i.price <= 0 ? ' <span style="color:#f87171;font-size:10px;">(بدون سعر)</span>' : ''}<div style="font-size:10px;color:#94a3b8;">${i.depts.join(' + ')}</div></td>
        <td style="padding:7px 6px;font-size:12px;color:#cbd5e1;">${i.qty} ${i.unit}</td>
        <td style="padding:7px 6px;font-size:12px;color:#fbbf24;">${formatMoney(i.price, i.currency)}</td>
        <td style="padding:7px 6px;font-size:12px;font-weight:bold;color:#34d399;">${formatMoney(i.total, i.currency)}</td>
      </tr>`).join('');

    const waText = countsOnly
      ? [`🔢 *كشف مفصّل للأعداد (${label})*`, '────────────────────', ...Object.entries(byUnit).map(([u, t]) => `• إجمالي (${u}): *${t}*`), '────────────────────', ...items.map(i => `• ${i.name}: *${i.qty} ${i.unit}*`)].join('\n')
      : [`📦 *كشف المستودع الكامل (${label})*`, '────────────────────', ...items.map(i => `• ${i.name}: ${i.qty} ${i.unit} × ${formatMoney(i.price, i.currency)} = *${formatMoney(i.total, i.currency)}*`), '────────────────────', `💰 *الإجمالي:* *${formatMoney(totalUsd, 'USD')}*`].join('\n');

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
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
          <button id="wbRpCopy" type="button" style="padding:8px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-weight:bold;cursor:pointer;">📋 نسخ</button>
          <button id="wbRpWa" type="button" style="padding:8px 14px;border-radius:8px;border:none;background:#22c55e;color:#020617;font-weight:bold;cursor:pointer;">📲 واتساب</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('wbRpClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.getElementById('wbRpCopy').onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(waText).catch(() => {}); };
    document.getElementById('wbRpWa').onclick = () => { window.open(`https://wa.me/?text=${encodeURIComponent(waText)}`, '_blank'); };
  }

  function renderBar() {
    const cards = findMaterialCards();
    if (!cards.length) return;

    const deptMap = loadDeptMap();
    const allParsed = cards.map(c => parseCardData(c, deptMap));

    allParsed.forEach(item => {
      let badge = item.card.querySelector('.laith-item-total-badge');
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'laith-item-total-badge';
        badge.style.cssText = 'margin-top:6px;padding:4px 8px;border-radius:8px;background:#020617;border:1px solid #10b981;color:#34d399;font-size:11px;font-weight:bold;text-align:center;';
        item.card.appendChild(badge);
      }
      badge.textContent = item.price > 0 ? `الإجمالي: ${formatMoney(item.total, item.currency)}` : 'الإجمالي: بدون سعر ⚠️';
      badge.style.borderColor = item.price > 0 ? '#10b981' : '#ef4444';
      badge.style.color = item.price > 0 ? '#34d399' : '#fca5a5';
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
    allParsed.forEach(item => {
      const ok = (!q || (item.card.textContent || '').toLowerCase().includes(q)) && (activeDeptFilter === 'الكل' || item.depts.includes(activeDeptFilter));
      item.card.style.display = ok ? '' : 'none';
      if (ok) visible.push(item);
    });

    document.getElementById('wbFullBtn').onclick = () => openReport(visible, activeDeptFilter, false);
    document.getElementById('wbCountsBtn').onclick = () => openReport(visible, activeDeptFilter, true);
    document.getElementById('wbTotalBtn').onclick = () => openTotalModal(allParsed);
  }

  document.addEventListener('click', () => setTimeout(renderBar, 250), true);
  setTimeout(renderBar, 400);
  setTimeout(renderBar, 1200);
})();
