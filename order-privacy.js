/* === خصوصية الطلبيات + ترقيم L1 (بدون تكرار أبداً + فك تعارض L6) + حصر الحذف وإضافة المواد بالإدارة + القائمة أقسام فقط في نموذج الطلبية الجديدة فقط === */
(function () {
  'use strict';

  const ORDER_MAP_KEY = 'laith_order_seq_map';
  const ORDER_SEQ_KEY = 'laith_order_seq_counter';
  const ORDER_META_KEY = 'laith_order_private_meta';
  const ORDERS_TRACK_KEY = 'laith_orders_delivery_tracker';
  const FIX_L6_KEY = 'laith_fixed_l6_conflict_v1';

  function loadJson(k, fb) {
    try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch (_) { return fb; }
  }

  function saveJson(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
  }

  // إصلاح لمرة واحدة فقط: فك ارتباط أي طلبية جديدة عالقة بالرقم L6 وتحديث العداد إلى 6 على الأقل
  (function fixL6Once() {
    try {
      if (localStorage.getItem(FIX_L6_KEY) === '1') return;
      const map = loadJson(ORDER_MAP_KEY, {});
      let changed = false;
      Object.keys(map).forEach(k => {
        if (map[k] === 'L6') {
          delete map[k];
          changed = true;
        }
      });
      if (changed) saveJson(ORDER_MAP_KEY, map);
      if (Number(localStorage.getItem(ORDER_SEQ_KEY) || '0') < 6) {
        localStorage.setItem(ORDER_SEQ_KEY, '6');
      }
      localStorage.setItem(FIX_L6_KEY, '1');
    } catch (_) {}
  })();

  function isAdmin() {
    const allText = document.body.innerText || '';
    return allText.includes('أبو ليث') || allText.includes('العمال والصلاحيات') || allText.includes('الإدارة العامة') || allText.includes('أدوات الإدارة');
  }

  function getOrAssignSeqId(rawId) {
    const clean = String(rawId || '').trim().toUpperCase().replace(/\s+/g, '');
    if (/^L\d+$/.test(clean)) return clean;

    const map = loadJson(ORDER_MAP_KEY, {});
    if (map[clean]) return map[clean];

    // فحص أعلى رقم L موجود فعلياً في كل الأماكن حتى لا يتكرر أي رقم أبداً
    let maxNum = Number(localStorage.getItem(ORDER_SEQ_KEY) || '0');

    Object.values(map).forEach(val => {
      const m = String(val || '').match(/^L(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });

    const trackerList = loadJson(ORDERS_TRACK_KEY, []);
    if (Array.isArray(trackerList)) {
      trackerList.forEach(o => {
        const m = String((o && o.code) || '').match(/^L(\d+)$/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      });
    }

    const counter = maxNum + 1;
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

  /* === تحويل القائمة إلى أقسام فقط + حقل "شو هي الشغلة؟ (إجباري)" في نموذج الإضافة فقط === */
  function enhanceNewOrderItemInput() {
    document.querySelectorAll('.laith-required-item-wrap').forEach(w => {
      const parentTxt = (w.parentElement ? w.parentElement.textContent : '') || '';
      if (parentTxt.includes('إرجاع للقسم') || parentTxt.includes('تحويل للتنجيد')) {
        w.remove();
      }
    });

    const selects = Array.from(document.querySelectorAll('select')).filter(sel => {
      const hasSection = Array.from(sel.options).some(o => (o.textContent || '').includes('نجارة الطقومة') || (o.textContent || '').includes('نجارة غرف'));
      if (!hasSection) return false;

      const parentTxt = (sel.parentElement ? sel.parentElement.textContent : '') || '';
      if (parentTxt.includes('إرجاع للقسم')) return false;

      const optTexts = Array.from(sel.options).map(o => o.textContent || '').join(' ');
      return optTexts.includes('طقم سبور') || optTexts.includes('غرفة نوم') || optTexts.includes('صالون ملكي');
    });

    selects.forEach(sel => {
      if (sel.dataset.laithCustomItemDone) return;
      sel.dataset.laithCustomItemDone = '1';

      const opts = Array.from(sel.options);
      const keptSections = new Set();
      opts.forEach(opt => {
        const t = (opt.textContent || '').trim();
        let sectionName = '';
        if (t.includes('نجارة الطقومة')) sectionName = 'نجارة الطقومة';
        else if (t.includes('نجارة غرف')) sectionName = 'نجارة غرف ونجارة عامة';

        if (sectionName) {
          if (keptSections.has(sectionName)) {
            opt.remove();
          } else {
            keptSections.add(sectionName);
            opt.textContent = sectionName;
          }
        }
      });

      const wrap = document.createElement('div');
      wrap.className = 'laith-required-item-wrap';
      wrap.style.cssText = 'margin:6px 0 8px 0;direction:rtl;font-family:inherit;';
      wrap.innerHTML = `
        <label style="display:block;font-size:12px;font-weight:bold;color:#fde68a;margin-bottom:4px;">
          شو هي الشغلة؟ (إجباري) *
        </label>
        <input type="text" class="laith-required-item-input" required placeholder="اكتب اسم الصنف (مثلاً: سجلونة زان، طاولة سفرة، خزانة...)"
          style="width:100%;padding:9px 10px;border-radius:8px;border:1.5px solid #f59e0b;background:#020617;color:#fff;font-size:13px;font-family:inherit;box-sizing:border-box;" />
        <div class="laith-required-item-err" style="display:none;margin-top:4px;font-size:11px;color:#fca5a5;font-weight:bold;">
          ⚠️ لازم تكتب شو هي الشغلة قبل ما تحفظ الطلبية!
        </div>
      `;
      sel.parentElement.insertBefore(wrap, sel);

      const itemInp = wrap.querySelector('.laith-required-item-input');
      const errDiv = wrap.querySelector('.laith-required-item-err');

      const form = sel.closest('form') || sel.closest('div[role="dialog"]') || sel.parentElement.parentElement.parentElement;
      if (form) {
        const submitBtns = Array.from(form.querySelectorAll('button')).filter(b => {
          const t = (b.textContent || '').trim();
          return b.type === 'submit' || t.includes('إضافة') || t.includes('حفظ') || t.includes('إنشاء') || t.includes('تسجيل');
        });

        submitBtns.forEach(btn => {
          if (btn.dataset.laithItemGuard) return;
          btn.dataset.laithItemGuard = '1';
          btn.addEventListener('click', function (e) {
            const val = (itemInp.value || '').trim();
            if (!val) {
              e.preventDefault();
              e.stopPropagation();
              e.stopImmediatePropagation();
              errDiv.style.display = 'block';
              itemInp.style.borderColor = '#ef4444';
              itemInp.focus();
              return false;
            }
            errDiv.style.display = 'none';
            itemInp.style.borderColor = '#10b981';

            const modelInp = Array.from(form.querySelectorAll('input, textarea')).find(i =>
              i !== itemInp && /موديل|مقاس|وصف|بيان/.test((i.placeholder || '') + ' ' + (i.name || ''))
            );
            if (modelInp && !modelInp.value.includes(val)) {
              modelInp.value = modelInp.value.trim() ? `${val} — ${modelInp.value.trim()}` : val;
              modelInp.dispatchEvent(new Event('input', { bubbles: true }));
              modelInp.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }, true);
        });
      }

      itemInp.addEventListener('input', () => {
        if ((itemInp.value || '').trim()) {
          errDiv.style.display = 'none';
          itemInp.style.borderColor = '#10b981';
        }
      });
    });
  }

  function applyPrivacyAndNumbering() {
    const admin = isAdmin();
    const meta = loadJson(ORDER_META_KEY, {});

    document.querySelectorAll('button, a, summary').forEach(el => {
      const txt = (el.textContent || '').trim();
      if (txt.includes('حذف من الورشة') || txt.includes('إضافة مادة جديدة للقسم') || txt.includes('إضافة مادة جديدة')) {
        el.style.display = admin ? '' : 'none';
      }
    });

    document.querySelectorAll('div, section, fieldset').forEach(el => {
      if (el.children.length > 0 && el.children.length <= 6) {
        const txt = (el.textContent || '').trim();
        if (txt.startsWith('إضافة مادة جديدة للقسم') && txt.length < 220) {
          el.style.display = admin ? '' : 'none';
        }
      }
    });

    enhanceNewOrderItemInput();

    const seenBoxes = new Set();
    document.querySelectorAll('.laith-admin-private-box').forEach(b => {
      const bid = b.dataset.seqId || '';
      if (!bid || seenBoxes.has(bid)) {
        b.remove();
      } else {
        seenBoxes.add(bid);
      }
    });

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
