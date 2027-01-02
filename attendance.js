/* === نظام الحضور والانصراف الذكي (GPS) + الإضافي + حماية نسيان الانصراف + تذكير 6 المسا (إشعار + واتساب) ===
 * معمل الليث لتصنيع المفروشات - دمشق، جرمانا (F8WR+FWJ)
 * النطاق المسموح: 60 متر
 * ساعة الإضافي: بنفس سعر الساعة العادية (×1)
 */
(function () {
  'use strict';

  // إحداثيات المعمل (F8WR+FWJ، دمشق - جرمانا)
  const WORKSHOP_LAT = 33.49621;
  const WORKSHOP_LNG = 36.34229;
  const ALLOWED_RADIUS_METERS = 60; // النطاق المسموح حول المعمل بالمتر
  const OVERTIME_MULTIPLIER = 1.0; // سعر ساعة الإضافي = نفس سعر الساعة العادية (×1)
  const REMINDER_HOUR = 18; // الساعة 6:00 مساءً (بنظام 24 ساعة)

  const ACTIVE_SHIFTS_KEY = 'laith_active_attendance_shifts';
  const REMINDER_SENT_KEY = 'laith_att_6pm_notified_date';

  function loadShifts() {
    try {
      return JSON.parse(localStorage.getItem(ACTIVE_SHIFTS_KEY) || '{}') || {};
    } catch (_) {
      return {};
    }
  }

  function saveShifts(obj) {
    try {
      localStorage.setItem(ACTIVE_SHIFTS_KEY, JSON.stringify(obj));
    } catch (_) {}
  }

  function getCore() {
    return window.LAITH_CORE || null;
  }

  function getDb() {
    const core = getCore();
    if (core && typeof core.getDb === 'function') return core.getDb();
    return window.db || null;
  }

  function getSession() {
    const core = getCore();
    if (core && typeof core.getSession === 'function') return core.getSession();
    return null;
  }

  function saveDbAndRender() {
    const core = getCore();
    if (core && typeof core.saveDb === 'function') core.saveDb();
    else if (typeof window.saveDb === 'function') window.saveDb();

    if (core && typeof core.render === 'function') core.render();
    else if (typeof window.render === 'function') window.render();
  }

  function toast(msg) {
    const core = getCore();
    if (core && typeof core.showToast === 'function') core.showToast(msg);
    else alert(msg);
  }

  function normalizeSyriaWa(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('09') && d.length === 10) return '963' + d.slice(1);
    if (d.startsWith('00')) return d.slice(2);
    return d;
  }

  function openWhatsappReminder(worker) {
    if (!worker) return;
    const phone = normalizeSyriaWa(worker.whatsapp);
    if (!phone) {
      toast('لا يوجد رقم واتساب مسجّل لهذا العامل');
      return;
    }
    const msg = `يعطيك العافية ${worker.name}، الساعة صارت 6:00 المسا — لا تنسَ تكبس «تسجيل انصراف» على بوابة العمال في معمل الليث حتى تنزل يوميتك.`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  }

  // طلب صلاحية إشعارات المتصفح للعامل
  function requestNotificationPermission() {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
      }
    } catch (_) {}
  }

  // فحص الساعة 6:00 المسا وإرسال إشعار المتصفح تلقائياً للعامل إن كان لسا داخل الدوام
  function check6PmReminder() {
    const session = getSession();
    const now = new Date();
    if (now.getHours() < REMINDER_HOUR) return;

    const today = getTodayIso();
    const shifts = loadShifts();

    if (session && session.type === 'worker') {
      const cur = shifts[session.workerId];
      if (!cur || !cur.checkInIso || cur.date !== today) return;

      const lastNotified = localStorage.getItem(REMINDER_SENT_KEY + '_' + session.workerId);
      if (lastNotified !== today) {
        localStorage.setItem(REMINDER_SENT_KEY + '_' + session.workerId, today);
        const text = '⏰ الساعة صارت 6:00 المسا — لا تنسَ تضغط «تسجيل انصراف» لتثبيت يوميتك!';
        toast(text);
        try {
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('معمل الليث لتصنيع المفروشات', {
              body: text,
              tag: 'laith-6pm-checkout'
            });
          }
        } catch (_) {}
      }
    }
  }

  // حساب المسافة بالمتر بين نقطتين (Haversine formula)
  function calcDistanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  function getTodayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatTimeHHMM(dateObj) {
    const h = String(dateObj.getHours()).padStart(2, '0');
    const m = String(dateObj.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  function computeRates(w) {
    const weekly = Number(w.weeklyWageUsd || 0);
    const days = Math.max(1, Number(w.daysPerWeek || 6));
    const hours = Math.max(1, Number(w.hoursPerDay || 9));
    const dayRate = weekly / days;
    const hourRate = dayRate / hours;
    return { weekly, days, hours, dayRate, hourRate };
  }

  // حماية نسيان الانصراف: إغلاق أي شفت قديم من يوم سابق بدون حساب 24 ساعة وهمية
  function cleanupStaleShifts() {
    const today = getTodayIso();
    const shifts = loadShifts();
    const db = getDb();
    let changed = false;

    Object.keys(shifts).forEach(workerId => {
      const s = shifts[workerId];
      if (s && s.date && s.date < today) {
        if (db && Array.isArray(db.workers)) {
          const worker = db.workers.find(x => x.id === workerId);
          if (worker) {
            if (!Array.isArray(worker.logs)) worker.logs = [];
            worker.logs.unshift({
              id: 'WL-MISS-' + Date.now() + '-' + workerId,
              date: s.date,
              type: 'hours',
              hours: 0,
              startTime: s.checkInTime || '',
              endTime: '—',
              amountUsd: 0,
              note: `⚠️ نسي تسجيل انصراف (دخول ${s.checkInTime || ''}) — يرجى المراجعة من الإدارة`
            });
            changed = true;
          }
        }
        delete shifts[workerId];
        saveShifts(shifts);
      }
    });

    if (changed) {
      saveDbAndRender();
    }
  }

  function verifyLocation(onOk, onFail) {
    if (!navigator.geolocation) {
      onFail('جهازك لا يدعم تحديد الموقع (GPS).');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        const dist = calcDistanceMeters(latitude, longitude, WORKSHOP_LAT, WORKSHOP_LNG);
        if (dist <= ALLOWED_RADIUS_METERS) {
          onOk(dist);
        } else {
          onFail(`أنت خارج نطاق المعمل (المسافة الحالية: ${dist} متر، المسموح: ${ALLOWED_RADIUS_METERS} متر).`);
        }
      },
      err => {
        if (err.code === 1) onFail('يرجى السماح بصلاحية الموقع (GPS) في المتصفح لتسجيل الدوام.');
        else onFail('تعذر تحديد موقعك حالياً، تأكد من تشغيل الـ GPS بالهاتف.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function mountAttendanceBox() {
    const payrollView = document.getElementById('payrollView');
    if (!payrollView || payrollView.classList.contains('hidden')) return;

    const session = getSession();
    const db = getDb();
    if (!session || !db || !Array.isArray(db.workers)) return;

    cleanupStaleShifts();
    check6PmReminder();

    const existing = document.getElementById('laithAttendanceBox');
    if (existing) {
      updateAttendanceUi();
      return;
    }

    const box = document.createElement('div');
    box.id = 'laithAttendanceBox';
    box.className = 'panel panel-gold stack-sm';
    box.style.cssText = 'padding:16px;margin-bottom:14px;border:1.5px solid #10b981;background:#0b1220;';

    if (session.type === 'worker') {
      box.innerHTML = `
        <div class="flex-between">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:900;color:#34d399;">📍 تسجيل الحضور والانصراف (بالـ GPS)</h3>
            <p class="xs muted" style="margin:3px 0 0;">يتم التحقق من وجودك داخل معمل الليث (جرمانا) • النطاق: ${ALLOWED_RADIUS_METERS} متر</p>
          </div>
          <span id="attStatusBadge" class="badge badge-gold">غير مسجّل دخول</span>
        </div>
        <div id="att6pmBanner" class="hidden" style="padding:8px 10px;border-radius:10px;background:rgba(225,29,72,0.2);border:1px solid #fb7185;color:#fecdd3;font-size:12px;font-weight:900;">
          ⏰ الساعة صارت 6:00 المسا — لا تنسَ الضغط على «تسجيل انصراف» لتثبيت يوميتك!
        </div>
        <div id="attActiveInfo" class="xs bold" style="color:#fbbf24;"></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px;">
          <button id="attCheckInBtn" type="button" class="btn btn-emerald" style="flex:1;min-width:140px;padding:12px;font-size:14px;">🟢 تسجيل دخول (بدء الدوام)</button>
          <button id="attCheckOutBtn" type="button" class="btn btn-crimson" style="flex:1;min-width:140px;padding:12px;font-size:14px;">🔴 تسجيل انصراف (نهاية الدوام)</button>
        </div>
        <div id="attMsg" class="xs bold" style="margin-top:4px;"></div>
      `;
    } else {
      box.innerHTML = `
        <div class="flex-between">
          <div>
            <h3 style="margin:0;font-size:15px;font-weight:900;color:#34d399;">📍 متابعة الحضور والانصراف + الإضافي (GPS)</h3>
            <p class="xs muted" style="margin:3px 0 0;">جرمانا (F8WR+FWJ) • النطاق: ${ALLOWED_RADIUS_METERS} متر • تذكير الانصراف: 6:00 م</p>
          </div>
          <span id="attAdminCountBadge" class="badge badge-emerald">0 متواجدون حالياً</span>
        </div>
        <div id="attAdminActiveList" class="xs stack-sm" style="margin-top:8px;"></div>
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid #1e293b;">
          <div class="xs bold" style="color:#fbbf24;margin-bottom:6px;">⏰ تسجيل ساعات إضافية يدوياً (نفس سعر الساعة العادية):</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="attOtWorkerSel" class="sel" style="flex:1.5;min-width:130px;padding:7px;"></select>
            <input id="attOtHoursInp" type="number" step="0.5" min="0.5" placeholder="الساعات" class="inp ltr" style="width:90px;padding:7px;" />
            <input id="attOtNoteInp" type="text" placeholder="ملاحظة (اختياري)" class="inp" style="flex:1.2;min-width:120px;padding:7px;" />
            <button id="attOtAddBtn" type="button" class="btn btn-sm btn-gold">+ إضافة إضافي</button>
          </div>
        </div>
      `;
    }

    const firstChild = payrollView.firstElementChild;
    if (firstChild && firstChild.nextSibling) {
      payrollView.insertBefore(box, firstChild.nextSibling);
    } else {
      payrollView.appendChild(box);
    }

    if (session.type === 'worker') {
      document.getElementById('attCheckInBtn').onclick = () => handleCheckIn(session.workerId);
      document.getElementById('attCheckOutBtn').onclick = () => handleCheckOut(session.workerId);
    } else {
      const otBtn = document.getElementById('attOtAddBtn');
      if (otBtn) otBtn.onclick = handleAdminAddOvertime;
    }

    updateAttendanceUi();
  }

  function updateAttendanceUi() {
    const session = getSession();
    const db = getDb();
    if (!session || !db) return;

    const shifts = loadShifts();
    const now = new Date();
    const isAfter6 = now.getHours() >= REMINDER_HOUR;

    if (session.type === 'worker') {
      const badge = document.getElementById('attStatusBadge');
      const info = document.getElementById('attActiveInfo');
      const banner = document.getElementById('att6pmBanner');
      const inBtn = document.getElementById('attCheckInBtn');
      const outBtn = document.getElementById('attCheckOutBtn');
      if (!badge || !info || !inBtn || !outBtn) return;

      const cur = shifts[session.workerId];
      if (cur && cur.checkInIso) {
        badge.className = 'badge badge-emerald';
        badge.textContent = '🟢 داخل الدوام';
        info.textContent = `وقت الدخول اليوم: ${cur.checkInTime} (${cur.date})`;
        if (banner) banner.classList.toggle('hidden', !isAfter6);
        inBtn.disabled = true;
        inBtn.style.opacity = '0.5';
        outBtn.disabled = false;
        outBtn.style.opacity = '1';
      } else {
        badge.className = 'badge badge-gold';
        badge.textContent = 'غير مسجّل دخول';
        info.textContent = '';
        if (banner) banner.classList.add('hidden');
        inBtn.disabled = false;
        inBtn.style.opacity = '1';
        outBtn.disabled = true;
        outBtn.style.opacity = '0.5';
      }
    } else {
      const badge = document.getElementById('attAdminCountBadge');
      const listEl = document.getElementById('attAdminActiveList');
      const selEl = document.getElementById('attOtWorkerSel');

      if (selEl && Array.isArray(db.workers)) {
        const curVal = selEl.value;
        selEl.innerHTML = db.workers
          .map(w => `<option value="${w.id}">${w.name}</option>`)
          .join('');
        if (curVal && db.workers.some(w => w.id === curVal)) selEl.value = curVal;
      }

      if (!badge || !listEl) return;

      const activeIds = Object.keys(shifts).filter(id => shifts[id] && shifts[id].checkInIso);
      badge.textContent = `${activeIds.length} متواجدون حالياً`;
      if (!activeIds.length) {
        listEl.innerHTML = `<div class="muted">لا يوجد عمال مسجّلون دخول حالياً.</div>`;
        return;
      }
      listEl.innerHTML = activeIds.map(id => {
        const w = (db.workers || []).find(x => x.id === id);
        const s = shifts[id];
        const name = w ? w.name : id;
        return `<div style="padding:7px 10px;border-radius:8px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>🟢 <strong>${name}</strong> — <span style="color:#fbbf24;">دخول: ${s.checkInTime}</span></span>
          <button type="button" data-att-wa-remind="${id}" class="btn btn-xs btn-emerald">📲 تذكير واتساب</button>
        </div>`;
      }).join('');

      listEl.querySelectorAll('[data-att-wa-remind]').forEach(btn => {
        btn.onclick = () => {
          const w = (db.workers || []).find(x => x.id === btn.dataset.attWaRemind);
          openWhatsappReminder(w);
        };
      });
    }
  }

  function handleAdminAddOvertime() {
    const db = getDb();
    if (!db || !Array.isArray(db.workers)) return;
    const workerId = document.getElementById('attOtWorkerSel').value;
    const hours = Number(document.getElementById('attOtHoursInp').value || 0);
    const noteRaw = (document.getElementById('attOtNoteInp').value || '').trim();
    if (!workerId || hours <= 0) {
      toast('اختر العامل وأدخل عدد الساعات الإضافية');
      return;
    }
    const worker = db.workers.find(x => x.id === workerId);
    if (!worker) return;

    const rates = computeRates(worker);
    const otRate = rates.hourRate * OVERTIME_MULTIPLIER;
    const earned = rates.weekly > 0 ? Number((hours * otRate).toFixed(2)) : 0;

    if (!Array.isArray(worker.logs)) worker.logs = [];
    worker.logs.unshift({
      id: 'WL-OT-' + Date.now(),
      date: getTodayIso(),
      type: 'hours',
      hours: hours,
      amountUsd: earned,
      note: `⏰ إضافي يدوي (${hours} ساعة)${noteRaw ? ' — ' + noteRaw : ''}`
    });

    document.getElementById('attOtHoursInp').value = '';
    document.getElementById('attOtNoteInp').value = '';
    saveDbAndRender();
    toast(`✓ تم تسجيل ${hours} ساعة إضافية لـ ${worker.name}`);
  }

  function setMsg(text, isError) {
    const el = document.getElementById('attMsg');
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? '#fda4af' : '#34d399';
  }

  function handleCheckIn(workerId) {
    requestNotificationPermission();
    setMsg('⏳ جاري التحقق من الموقع (GPS)...', false);
    verifyLocation(
      dist => {
        const now = new Date();
        const shifts = loadShifts();
        shifts[workerId] = {
          date: getTodayIso(),
          checkInIso: now.toISOString(),
          checkInTime: formatTimeHHMM(now),
          distance: dist
        };
        saveShifts(shifts);
        setMsg(`✓ تم تسجيل الدخول بنجاح الساعة ${formatTimeHHMM(now)} (المسافة: ${dist} متر).`, false);
        toast('✓ تم تسجيل دخولك بنجاح');
        updateAttendanceUi();
      },
      errMsg => {
        setMsg('⚠️ ' + errMsg, true);
        toast(errMsg);
      }
    );
  }

  function handleCheckOut(workerId) {
    setMsg('⏳ جاري التحقق من الموقع (GPS)...', false);
    verifyLocation(
      () => {
        const db = getDb();
        if (!db || !Array.isArray(db.workers)) return;
        const worker = db.workers.find(x => x.id === workerId);
        const shifts = loadShifts();
        const cur = shifts[workerId];
        if (!worker || !cur || !cur.checkInIso) {
          setMsg('⚠️ لا يوجد تسجيل دخول نشط.', true);
          return;
        }

        const today = getTodayIso();
        if (cur.date && cur.date < today) {
          if (!Array.isArray(worker.logs)) worker.logs = [];
          worker.logs.unshift({
            id: 'WL-MISS-' + Date.now(),
            date: cur.date,
            type: 'hours',
            hours: 0,
            startTime: cur.checkInTime || '',
            endTime: '—',
            amountUsd: 0,
            note: `⚠️ نسي تسجيل انصراف (دخول ${cur.checkInTime || ''}) — يرجى المراجعة من الإدارة`
          });
          delete shifts[workerId];
          saveShifts(shifts);
          saveDbAndRender();
          setMsg('⚠️ تم إغلاق الدوام القديم بدون حساب ساعات لتغيّر اليوم. يمكنك الآن تسجيل دخول جديد.', true);
          toast('تم إغلاق الشفت القديم للمراجعة');
          updateAttendanceUi();
          return;
        }

        const now = new Date();
        const start = new Date(cur.checkInIso);
        const totalHours = Math.max(0.1, Number(((now - start) / (1000 * 60 * 60)).toFixed(2)));
        const rates = computeRates(worker);
        const regularCap = rates.hours;

        const regularHours = Number(Math.min(totalHours, regularCap).toFixed(2));
        const overtimeHours = Number(Math.max(0, totalHours - regularCap).toFixed(2));

        const regularEarned = rates.weekly > 0 ? Number((regularHours * rates.hourRate).toFixed(2)) : 0;
        const overtimeEarned = rates.weekly > 0 ? Number((overtimeHours * rates.hourRate * OVERTIME_MULTIPLIER).toFixed(2)) : 0;

        if (!Array.isArray(worker.logs)) worker.logs = [];

        worker.logs.unshift({
          id: 'WL-GPS-' + Date.now(),
          date: cur.date || today,
          type: 'hours',
          hours: regularHours,
          startTime: cur.checkInTime,
          endTime: formatTimeHHMM(now),
          amountUsd: regularEarned,
          note: `حضور وانصراف (GPS) من ${cur.checkInTime} إلى ${formatTimeHHMM(now)}${overtimeHours > 0 ? ' (دوام رسمي)' : ''}`
        });

        if (overtimeHours > 0) {
          worker.logs.unshift({
            id: 'WL-OT-' + (Date.now() + 1),
            date: cur.date || today,
            type: 'hours',
            hours: overtimeHours,
            startTime: cur.checkInTime,
            endTime: formatTimeHHMM(now),
            amountUsd: overtimeEarned,
            note: `⏰ إضافي تلقائي (GPS): ${overtimeHours} ساعة فوق الدوام الرسمي (بنفس سعر الساعة)`
          });
        }

        delete shifts[workerId];
        saveShifts(shifts);
        saveDbAndRender();
        const otText = overtimeHours > 0 ? ` (منها ${overtimeHours} ساعة إضافي)` : '';
        setMsg(`✓ تم تسجيل الانصراف — المجموع: ${totalHours} ساعة${otText}.`, false);
        toast(`✓ تم تسجيل انصرافك (${totalHours} ساعة${otText})`);
        updateAttendanceUi();
      },
      errMsg => {
        setMsg('⚠️ ' + errMsg, true);
        toast(errMsg);
      }
    );
  }

  setInterval(mountAttendanceBox, 1500);
  setTimeout(mountAttendanceBox, 600);
})();
