/* === خصوصية الطلبيات + ترقيم تسلسلي من L1 + حصر الحذف وإضافة المواد بالإدارة === */
(function () {
  'use strict';

  const ORDER_MAP_KEY = 'laith_order_seq_map';
  const ORDER_SEQ_KEY = 'laith_order_seq_counter';
  const ORDER_META_KEY = 'laith_order_private_meta';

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

  function getOrAssignSeqId(rawId) {
    const clean = String(rawId || '').trim().toUpperCase().replace(/\s+/g, '');
    if (/^L\d+$/.test(clean)) return clean;

    const map = loadJson(ORDER_MAP_KEY, {});
    if (map[clean]) return map[clean];

    let counter = Number(localStorage.getItem(ORDER_SEQ_KEY) || '0');
    counter += 1;
    const newId = 'L' + counter;
    map[clean] = newId;

    saveJson(ORDER_MAP_KEY, map);
    try { localStorage.setItem(ORDER_SEQ_KEY, String(counter)); } catch (_) {}
    return newId;
  }

  function openMetaModal(seqId) {
    const old = document.getElementById('laithOrderMetaModal');
    if (old) old.remove();

    const meta = loadJson(ORDER_META_KEY, {});
    const cur = meta[seqId] || { phone: '', address: '' };

    const ov = document.createElement('div');
    ov.id = 'laithOrderMetaModal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl;font-family:inherit;';
    ov.innerHTML = `
      <div style="width:100%;max-width:400px;background:#0b1220;border:1.5px solid #f59e0b;border-radius:16px;padding:16px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <h3 style="margin:0;color:#fbbf24;font-size:15px;">🔒 بيانات الزبون الخاصة — طلبية ${seqId}</h3>
          <button id="lomClose" type="button" style="width:30px;height:30px;border-radius:50%;border:1px solid #334155;background:#1e293b;color:#fff;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <label style="font-size:12px;color:#cbd5e1;">رقم موبايل الزبون (يظهر للإدارة فقط):
            <input id="lomPhone" type="tel" value="${cur.phone || ''}" placeholder="09xxxxxxxx" style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;" />
          </label>
          <label style="font-size:12px;color:#cbd5e1;">عنوان الزبون (يظهر للإدارة فقط):
            <input id="lomAddr" type="text" value="${cur.address || ''}" placeholder="المنطقة / الشارع / الطابق..." style="width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid #334155;background:#020617;color:#fff;box-sizing:border-box;font-family:inherit;" />
          </label>
          <button id="lomSave" type="button" style="margin-top:6px;padding:10px;border-radius:10px;border:none;background:#10b981;color:#020617;font-weight:bold;cursor:pointer;">💾 حفظ البيانات الخاصة</button>
        </div>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('lomClose').onclick = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.getElementById('lomSave').onclick = () => {
      meta[seqId] = {
        phone: (document.getElementById('lomPhone').value || '').trim(),
        address: (document.getElementById('lomAddr').value || '').trim()
      };
      saveJson(ORDER_META_KEY, meta);
      ov.remove();
      applyPrivacyAndNumbering();
    };
  }

  function applyPrivacyAndNumbering() {
    const admin = isAdmin();
    const meta = loadJson(ORDER_META_KEY, {});

    // 1) إخفاء زر "حذف من الورشة" وزر "إضافة مادة جديدة للقسم" عن غير الإدارة
    document.querySelectorAll('button, a, summary').forEach(el => {
      const txt = (el.textContent || '').trim();
      if (txt.includes('حذف من الورشة') || txt.includes('إضافة مادة جديدة للقسم') || txt.includes('إضافة مادة جديدة')) {
        el.style.display = admin ? '' : 'none';
      }
    });

    // إخفاء حاوية نموذج "إضافة مادة جديدة للقسم" عن غير الإدارة إن كانت مفتوحة
    document.querySelectorAll('div, section, fieldset').forEach(el => {
      if (el.children.length > 0 && el.children.length <= 6) {
        const txt = (el.textContent || '').trim();
        if (txt.startsWith('إضافة مادة جديدة للقسم') && txt.length < 220) {
          el.style.display = admin ? '' : 'none';
        }
      }
    });

    // 2) تنظيف أي صناديق مكررة
    const seenBoxes = new Set();
    document.querySelectorAll('.laith-admin-private-box').forEach(b => {
      const bid = b.dataset.seqId || '';
      if (!bid || seenBoxes.has(bid)) {
        b.remove();
      } else {
        seenBoxes.add(bid);
      }
    });

    // 3) ترقيم الطلبيات من L1
    const candidates = Array.from(document.querySelectorAll('div, span, p, h3, h4')).filter(el => {
      if (el.children.length > 0) return false;
      if (el.closest('.laith-admin-private-box') || el.closest('.laith-room-addon-box') || el.closest('#laithAdminToolsModal')) return false;
      const t = (el.textContent || '').trim();
      return /ORD-\d+#?/i.test(t) || el.dataset.laithSeqId;
    });

    const processedSeqIds = new Set();

    candidates.forEach(el => {
      let seqId = el.dataset.laithSeqId;
      if (!seqId) {
        const match = (el.textContent || '').match(/ORD-\d+#?/i);
        if (!match) return;
        seqId = getOrAssignSeqId(match[0]);
        el.dataset.laithSeqId = seqId;
        el.dataset.laithRawId = match[0];
        el.textContent = el.textContent.replace(match[0], seqId);
      }

      if (processedSeqIds.has(seqId)) return;
      processedSeqIds.add(seqId);

      let card = el.parentElement;
      for (let i = 0; i < 6 && card; i++) {
        if ((card.textContent || '').length > 100) break;
        card = card.parentElement;
      }
      if (!card) return;

      // 4) إخفاء رقم الهاتف فقط عن غير الإدارة (مع الحفاظ التام على اسم الزبون)
      const phoneLines = Array.from(card.querySelectorAll('div, span, p')).filter(n =>
        n.children.length === 0 && !n.closest('.laith-admin-private-box') && /09\d{8}/.test(n.textContent || '')
      );
      phoneLines.forEach(n => {
        if (!n.dataset.origText) n.dataset.origText = n.textContent;
        if (!admin) {
          n.textContent = n.dataset.origText.replace(/[•\-–—]?\s*09\d{8}/g, '').trim();
        } else {
          n.textContent = n.dataset.origText;
        }
      });

      // 5) شريط الإدارة الخاص بالرقم والعنوان وواتساب
      let box = document.querySelector(`.laith-admin-private-box[data-seq-id="${seqId}"]`);
      if (!admin) {
        if (box) box.remove();
        return;
      }

      const info = meta[seqId] || { phone: '', address: '' };
      if (!box) {
        box = document.createElement('div');
        box.className = 'laith-admin-private-box';
        box.dataset.seqId = seqId;
        box.style.cssText = 'margin:6px 0;padding:7px 10px;border-radius:10px;background:#020617;border:1px dashed #f59e0b;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11px;direction:rtl;';
        el.parentElement.insertAdjacentElement('afterend', box);
      }

      const waNum = (info.phone || '').replace(/\D/g, '').replace(/^0/, '963');
      box.innerHTML = `
        <div style="color:#fde68a;">
          <strong>🔒 خاص بالإدارة (${seqId}):</strong>
          ${info.phone ? ` 📞 ${info.phone}` : ' (لا يوجد رقم)'}
          ${info.address ? ` • 📍 ${info.address}` : ''}
        </div>
        <div style="display:flex;gap:5px;">
          ${waNum ? `<a href="https://wa.me/${waNum}" target="_blank" style="padding:3px 8px;border-radius:6px;background:#22c55e;color:#020617;font-weight:bold;text-decoration:none;">واتساب</a>` : ''}
          <button type="button" class="lom-edit-btn" style="padding:3px 8px;border-radius:6px;border:1px solid #f59e0b;background:#1e1b0b;color:#fbbf24;font-weight:bold;cursor:pointer;">تعديل</button>
        </div>
      `;
      box.querySelector('.lom-edit-btn').onclick = () => openMetaModal(seqId);
    });
  }

  setInterval(applyPrivacyAndNumbering, 1200);
  setTimeout(applyPrivacyAndNumbering, 500);
})();
