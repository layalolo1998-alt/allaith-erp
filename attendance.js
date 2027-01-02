/* === نظام الحضور والانصراف الذكي (GPS) لمعمل الليث لتصنيع المفروشات ===
 * إحداثيات المعمل: دمشق - جرمانا (F8WR+FWJ)
 * بدون كاميرا — خفيف وسريع — يحسب الساعات والأجر تلقائياً ويربطه مباشرة بـ db.workers
 */
(function () {
  'use strict';

  // إحداثيات المعمل (F8WR+FWJ، دمشق - جرمانا)
  const WORKSHOP_LAT = 33.49621;
  const WORKSHOP_LNG = 36.34229;
  const ALLOWED_RADIUS_METERS = 150; // النطاق المسموح حول المعمل بالمتر

  const ACTIVE_SHIFTS_KEY = 'laith_active_attendance_shifts';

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

  function computeRates(w) {
    const weekly = Number(w.weeklyWageUsd || 0);
    const days = Math.max(1, Number(w.daysPerWeek || 6));
    const hours = Math.max(1, Number(w.hoursPerDay || 9));
    const dayRate = weekly / days;
    const hourRate = dayRate / hours;
    return { weekly, days, hours, dayRate, hourRate };
  }

  function mountAttendanceBox() {
    const payrollView = document.getElementById('payrollView');
    if (!payrollView || payrollView.classList.contains('hidden')) return;

    const session = getSession();
    const db = getDb();
    if (!session || !db || !Array.isArray(db.workers)) return;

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
            <p class="xs muted" style="margin:3px 0 0;">يتم التحقق من وجودك داخل معمل الليث (جرمانا) قبل التسجيل</p>
          </div>
          <span id="attStatusBadge" class="badge badge-gold">غير مسجّل دخول</span>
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
            <h3 style="margin:0;font-size:15px;font-weight:900;color:#34d399;">📍 متابعة الحضور والانصراف النشط (GPS)</h3>
            <p class="xs muted" style="margin:3px 0 0;">إحداثيات المعمل: جرمانا (F8WR+FWJ) • النطاق المسموح: ${ALLOWED_RADIUS_METERS} متر</p>
          </div>
          <span id="attAdminCountBadge" class="badge badge-emerald">0 متواجدون حالياً</span>
        </div>
        <div id="attAdminActiveList" class="xs stack-sm" style="margin-top:8px;"></div>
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
    }

    updateAttendanceUi();
  }

  function updateAttendanceUi() {
    const session = getSession();
    const db = getDb();
    if (!session || !db) return;

    const shifts = loadShifts();

    if (session.type === 'worker') {
      const badge = document.getElementById('attStatusBadge');
      const info = document.getElementById('attActiveInfo');
      const inBtn = document.getElementById('attCheckInBtn');
      const outBtn = document.getElementById('attCheckOutBtn');
      if (!badge || !info || !inBtn || !outBtn) return;

      const cur = shifts[session.workerId];
      if (cur && cur.checkInIso) {
        badge.className = 'badge badge-emerald';
        badge.textContent = '🟢 داخل الدوام';
        info.textContent = `وقت الدخول اليوم: ${cur.checkInTime} (${cur.date})`;
        inBtn.disabled = true;
        inBtn.style.opacity = '0.5';
        outBtn.disabled = false;
        outBtn.style.opacity = '1';
      } else {
        badge.className = 'badge badge-gold';
        badge.textContent = 'غير مسجّل دخول';
        info.textContent = '';
        inBtn.disabled = false;
        inBtn.style.opacity = '1';
        outBtn.disabled = true;
        outBtn.style.opacity = '0.5';
      }
    } else {
      const badge = document.getElementById('attAdminCountBadge');
      const listEl = document.getElementById('attAdminActiveList');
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
        return `<div style="padding:7px 10px;border-radius:8px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;">
          <span>🟢 <strong>${name}</strong></span>
          <span style="color:#fbbf24;">دخول: ${s.checkInTime} (${s.date})</span>
        </div>`;
      }).join('');
    }
  }

  function setMsg(text, isError) {
    const el = document.getElementById('attMsg');
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? '#fda4af' : '#34d399';
  }

  function handleCheckIn(workerId) {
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

        const now = new Date();
        const start = new Date(cur.checkInIso);
        const diffHours = Math.max(0.1, Number(((now - start) / (1000 * 60 * 60)).toFixed(2)));
        const rates = computeRates(worker);
        const earned = rates.weekly > 0 ? Number((diffHours * rates.hourRate).toFixed(2)) : 0;

        if (!Array.isArray(worker.logs)) worker.logs = [];
        worker.logs.unshift({
          id: 'WL-GPS-' + Date.now(),
          date: cur.date || getTodayIso(),
          type: 'hours',
          hours: diffHours,
          startTime: cur.checkInTime,
          endTime: formatTimeHHMM(now),
          amountUsd: earned,
          note: `حضور وانصراف (GPS) من ${cur.checkInTime} إلى ${formatTimeHHMM(now)}`
        });

        delete shifts[workerId];
        saveShifts(shifts);
        saveDbAndRender();
        setMsg(`✓ تم تسجيل الانصراف بنجاح — مدة العمل: ${diffHours} ساعة.`, false);
        toast(`✓ تم تسجيل انصرافك (${diffHours} ساعة)`);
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
