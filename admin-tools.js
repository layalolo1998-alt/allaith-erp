/* === أدوات الإدارة العامة المستقلة (نواقص + مصاريف يومية + تقرير سريع + نسخة احتياطية) === */
(function () {
  'use strict';

  const EXPENSES_KEY = 'laith_daily_expenses_list';
  const BACKUP_EXCLUDE_KEYS = [];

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

  function formatNow() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    let h = d.getHours();
    const min = String(d.getMinutes()).padStart(2, '0');
    const p = h >= 12 ? 'م' : 'ص';
    h = h % 12 || 12;
    return { date: `${yyyy}/${mm}/${dd}`, time: `${String(h).padStart(2, '0')}:${min} ${p}` };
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

  function collectLowStockItems() {
    const results = [];
    const seen = new Set();
    const cards = Array.from(document.querySelectorAll('div')).filter(el => {
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      return t.includes('منخفض') && (t.includes('$') || t.includes('ل.س')) && t.length < 350 && el.children.length > 1;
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

    // قراءة من شريط التنبيه الأحمر كخيار احتياطي
    if (!results.length) {
      const alertEl = Array.from(document.querySelectorAll('div, p, span')).find(el =>
        (el.textContent || '').includes('تنبيه انخفاض رصيد مواد بالمستودع') && el.children.length <= 2
      );
      if (alertEl) {
        const raw = (alertEl.textContent || '').replace(/.*تنبيه انخفاض رصيد مواد بالمستودع:?/, '').trim();
        raw.split('•').map(s => s.trim()).filter(Boolean).forEach(part => {
          results.push({ name: part, qtyText: 'منخفض' });
        });
      }
    }
    return results;
  }

  function openAdminModal(initialTab) {
    const old = document.getElementById('laithAdminToolsModal');
    if (old) old.remove();

    let activeTab = initialTab || 'lowstock';

    const overlay = document.createElement('div');
    overlay.id = 'laithAdminToolsModal';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:999998;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:12px;direction:rtl;font-family:inherit;box-sizing:border-box;';

    overlay.innerHTML = `
      <div style="width:100%;max-width:620px;max-height:90vh;overflow-y:auto;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:16px;">⚙️ أدوات الإدارة العامة — معمل الليث</h3>
          <button id="latClose" type="button" style="width:32px;height:32px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;font-size:15px;">✕</button>
        </div>

        <div id="latTabs" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" data-tab="lowstock" style="flex:1;min-width:110px;padding:8px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">🛒 النواقص</button>
          <button type="button" data-tab="expenses" style="flex:1;min-width:110px;padding:8px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">💸 المصاريف</button>
          <button type="button" data-tab="report" style="flex:1;min-width:110px;padding:8px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">📊 تقرير سريع</button>
          <button type="button" data-tab="backup" style="flex:1;min-width:110px;padding:8px;border-radius:10px;border:1px solid #334155;font-weight:bold;font-size:12px;cursor:pointer;">💾 نسخة احتياطية</button>
        </div>

        <div id="latBody"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById('latClose').onclick = () => overlay.remove();
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

    function renderTab() {
      overlay.querySelectorAll('#latTabs button').forEach(btn => {
        const isAct = btn.dataset.tab === activeTab;
        btn.style.background = isAct ? '#f59e0b' : '#111827';
        btn.style.color = isAct ? '#020617' : '#e2e8f0';
        btn.style.borderColor = isAct ? '#f59e0b' : '#334155';
      });

      const body = document.getElementById('latBody');

      if (activeTab === 'lowstock') {
        const items = collectLowStockItems();
        const waText = [
          '🛒 *قائمة نواقص ومشتريات المستودع*',
          'معمل الليث لتصنيع المفروشات — جرمانا',
          `التاريخ: ${formatNow().date}`,
          '────────────────────',
          ...(items.length ? items.map(i => `• ${i.name} (${i.qtyText})`) : ['لا توجد نواقص ظاهرة حالياً — افتح قسم المستودع أولاً للتحديث'])
        ].join('\n');

        body.innerHTML = `
          <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">تجميع تلقائي لكل المواد المنخفضة لإرسالها للمورد بضغطة واحدة:</div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;">
            ${items.length ? items.map(i => `
              <div style="padding:9px 12px;border-radius:10px;background:#020617;border:1px solid #ef4444;display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:13px;font-weight:bold;color:#f8fafc;">⚠️ ${i.name}</span>
                <span style="font-size:12px;color:#fca5a5;">${i.qtyText}</span>
              </div>
            `).join('') : `<div style="padding:14px;border-radius:10px;background:#020617;border:1px solid #334155;text-align:center;color:#94a3b8;font-size:13px;">لا توجد نواقص مسجلة حالياً (لو بدك فحص دقيق افتح قسم المستودع أولاً)</div>`}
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
            <input id="latExpTitle" type="text" placeholder="البيان (كهرباء، نقل، ضيافة...)" style="grid-column:1/-1;padding:8px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#fff;font-family:inherit;" />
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
                  <div style="font-size:13px;font-weight:bold;color:#f8fafc;">${x.title}</div>
                  <div style="font-size:11px;color:#94a3b8;">${x.date} — ${x.time}</div>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="color:#f87171;font-size:13px;">${formatMoney(x.amt, x.cur)}</strong>
                  <button type="button" data-del-exp="${idx}" style="background:#450a0a;color:#fecaca;border:1px solid #ef4444;border-radius:6px;padding:3px 7px;cursor:pointer;font-size:11px;">حذف</button>
                </div>
              </div>
            `).join('') : `<div style="padding:12px;text-align:center;color:#94a3b8;font-size:12px;">لا توجد مصاريف مسجلة بعد</div>`}
          </div>
        `;

        document.getElementById('latExpAdd').onclick = () => {
          const t = (document.getElementById('latExpTitle').value || '').trim();
          const a = Number(document.getElementById('latExpAmt').value) || 0;
          const c = document.getElementById('latExpCur').value;
          if (!t || !a) return;
          const st = formatNow();
          list.unshift({ title: t, amt: a, cur: c, date: st.date, time: st.time });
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
        const lowItems = collectLowStockItems();
        const expList = loadJson(EXPENSES_KEY, []);
        let expUsd = 0, expSyp = 0;
        expList.forEach(x => { if (x.cur === 'SYP') expSyp += Number(x.amt) || 0; else expUsd += Number(x.amt) || 0; });
        const ordersCount = document.querySelectorAll('button').length ? Array.from(document.querySelectorAll('div, span')).filter(e => /^ORD-\d+#?$/i.test((e.textContent || '').trim())).length : 0;

        const st = formatNow();
        const waText = [
          '📊 *تقرير الإدارة السريع — معمل الليث*',
          `التاريخ: ${st.date} — ${st.time}`,
          '────────────────────',
          `⚠️ مواد منخفضة الرصيد: *${lowItems.length}*`,
          `📦 طلبيات ظاهرة بالشاشة: *${ordersCount}*`,
          `💸 مصاريف يومية ($): *${formatMoney(expUsd, 'USD')}*`,
          `💵 مصاريف يومية (ل.س): *${formatMoney(expSyp, 'SYP')}*`
        ].join('\n');

        body.innerHTML = `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">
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
            <div style="padding:12px;border-radius:12px;background:#020617;border:1px solid #10b981;">
              <div style="font-size:11px;color:#94a3b8;">عدد حركات المصاريف</div>
              <div style="font-size:20px;font-weight:bold;color:#34d399;">${expList.length}</div>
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
            احفظ نسخة احتياطية من كل بيانات المعمل المحلية (الأقسام، سطور الكشف، المصاريف، الإعدادات) على جهازك، حتى لو انمسح الكاش ترجع كل شي بثانية:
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
            if (!BACKUP_EXCLUDE_KEYS.includes(k)) dump[k] = localStorage.getItem(k);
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
              Object.keys(data).forEach(k => localStorage.setItem(k, data[k]));
              document.getElementById('latBakMsg').textContent = '✓ تم الاسترجاع بنجاح! رح يتحدّث التطبيق الآن...';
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

  function mountFloatingButton() {
    if (!document.body) return;
    let btn = document.getElementById('laithAdminFab');
    if (!isLoggedIn()) {
      if (btn) btn.remove();
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'laithAdminFab';
      btn.type = 'button';
      btn.textContent = '⚙️ أدوات الإدارة';
      btn.style.cssText = 'position:fixed;bottom:14px;right:14px;z-index:999991;background:#f59e0b;color:#020617;border:2px solid #020617;border-radius:12px;padding:8px 13px;font-weight:bold;font-size:12px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.45);font-family:inherit;';
      btn.onclick = () => openAdminModal('lowstock');
      document.body.appendChild(btn);
    }
  }

  setInterval(mountFloatingButton, 1500);
  setTimeout(mountFloatingButton, 600);
})();
