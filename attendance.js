/* === نظام الحضور والانصراف الذكي (GPS) + تأكيد ثنائي (دخول وخروج) + إشعارات بلوحة الإدارة ===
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
  const REMINDER_HOUR = 18; // الساعة 6:00 مساءً

  const ACTIVE_SHIFTS_KEY = 'laith_active_attendance_shifts';
  const PENDING_IN_KEY = 'laith_pending_checkin_reqs';
  const PENDING_OUT_KEY = 'laith_pending_checkout_reqs';
  const REMINDER_SENT_KEY = 'laith_att_6pm_notified_date';

  function ensureDbAttendance() {
    const db = getDb();
    if (!db) return null;
    if (!db.attendance || typeof db.attendance !== 'object') {
      db.attendance = { shifts: {}, pendingIn: {}, pendingOut: {} };
    }
    if (!db.attendance.shifts || typeof db.attendance.shifts !== 'object') db.attendance.shifts = {};
    if (!db.attendance.pendingIn || typeof db.attendance.pendingIn !== 'object') db.attendance.pendingIn = {};
    if (!db.attendance.pendingOut || typeof db.attendance.pendingOut !== 'object') db.attendance.pendingOut = {};
    return db.attendance;
  }

  function loadJson(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}') || {};
    } catch (_) {
      return {};
    }
  }
  function saveJson(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (_) {}
  }

  function syncCloud() {
    const core = getCore();
    if (core && typeof core.saveDb === 'function') core.saveDb();
    else if (typeof window.saveDb === 'function') window.saveDb();
    if (typeof window.pushCloudNow === 'function') {
      setTimeout(() => { try { window.pushCloudNow(); } catch (_) {} }, 150);
    }
  }

  function loadShifts() {
    const att = ensureDbAttendance();
    if (att) return att.shifts;
    return loadJson(ACTIVE_SHIFTS_KEY);
  }
  function saveShifts(o) {
    saveJson(ACTIVE_SHIFTS_KEY, o);
    const att = ensureDbAttendance();
    if (att) { att.shifts = o; syncCloud(); }
  }
  function loadPendingIn() {
    const att = ensureDbAttendance();
    if (att) return att.pendingIn;
    return loadJson(PENDING_IN_KEY);
  }
  function savePendingIn(o) {
    saveJson(PENDING_IN_KEY, o);
    const att = ensureDbAttendance();
    if (att) { att.pendingIn = o; syncCloud(); }
  }
  function loadPendingOut() {
    const att = ensureDbAttendance();
    if (att) return att.pendingOut;
    return loadJson(PENDING_OUT_KEY);
  }
  function savePendingOut(o) {
    saveJson(PENDING_OUT_KEY, o);
    const att = ensureDbAttendance();
    if (att) { att.pendingOut = o; syncCloud(); }
  }

  function getCore() { return window.LAITH_CORE || null; }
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

  function requestNotificationPermission() {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
      }
    } catch (_) {}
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

  function computeRates(w) {
    const weekly = Number(w.weeklyWageUsd || 0);
    const days = Math.max(1, Number(w.daysPerWeek || 6));
    const hours = Math.max(1, Number(w.hoursPerDay || 9));
    const dayRate = weekly / days;
    const hourRate = dayRate / hours;
    return { weekly, days, hours, dayRate, hourRate };
  }

  // حماية نسيان الانصراف: إذا تغيّر اليوم والعامل لسا داخل الدوام، يتحول لطلب مراجعة عند الإدارة (0 ساعة)
  function cleanupStaleShifts() {
    const today = getTodayIso();
    const shifts = loadShifts();
    const pOut = loadPendingOut();
    let changed = false;

    Object.keys(shifts).forEach(workerId => {
      const s = shifts[workerId];
      if (s && s.date && s.date < today) {
        pOut[workerId] = {
          workerId,
          date: s.date,
          checkInIso: s.checkInIso,
          checkInTime: s.checkInTime,
          checkOutIso: '',
          checkOutTime: 'نسي الانصراف',
          totalHours: 0,
          regularHours: 0,
          overtimeHours: 0,
          missedCheckout: true,
          distance: s.distance || 0
        };
        delete shifts[workerId];
        changed = true;
      }
    });

    if (changed) {
      saveShifts(shifts);
      savePendingOut(pOut);
    }
  }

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

  function verifyLocation(onOk, onFail) {
    if (!navigator.geolocation) {
      onFail('جهازك لا يدعم تحديد الموقع (GPS).');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude, longitude } = pos.coords;
        const dist = calcDistanceMeters(latitude, longitude, WORKSHOP_LAT, WORKSHOP_LNG);
        if (dist <= ALLOWED_RADIUS_METERS) onOk(dist);
        else onFail(`أنت خارج نطاق المعمل (المسافة الحالية: ${dist} متر، المسموح: ${ALLOWED_RADIUS_METERS} متر).`);
      },
      err => {
        if (err.code === 1) onFail('يرجى السماح بصلاحية الموقع (GPS) في المتصفح لتسجيل الدوام.');
        else onFail('تعذر تحديد موقعك حالياً، تأكد من تشغيل الـ GPS بالهاتف.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function getPendingCounts() {
    const pIn = Object.keys(loadPendingIn()).length;
    const pOut = Object.keys(loadPendingOut()).length;
    return { pIn, pOut, total: pIn + pOut };
  }

  // ===== بناء محتوى صندوق تأكيدات المدير (مشترك بين الإدارة العامة وبوابة العمال) =====
  function buildAdminAttendanceHtml(prefix) {
    const db = getDb();
    const shifts = loadShifts();
    const pIn = loadPendingIn();
    const pOut = loadPendingOut();
    const pInIds = Object.keys(pIn);
    const pOutIds = Object.keys(pOut);
    const activeIds = Object.keys(shifts).filter(id => shifts[id] && shifts[id].checkInIso);

    const pInHtml = pInIds.length === 0
      ? ''
      : `<div style="margin-top:8px;padding:10px;border-radius:10px;background:rgba(245,158,11,0.12);border:1px solid #fbbf24;">
          <div class="xs bold" style="color:#fcd34d;margin-bottom:6px;">🟢 طلبات دخول بانتظار تأكيدك (${pInIds.length}):</div>
          ${pInIds.map(id => {
            const r = pIn[id];
            const w = (db.workers || []).find(x => x.id === id);
            const name = w ? w.name : id;
            return `<div style="padding:8px;border-radius:8px;background:#020617;border:1px solid #334155;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="xs"><strong>${name}</strong> — وقت الدخول المسجّل: <strong style="color:#34d399;">${r.checkInTime}</strong> (${r.date}) • ${r.distance || 0}م</div>
              <div style="display:flex;gap:6px;">
                <button type="button" data-att-approve-in="${id}" class="btn btn-xs btn-emerald">✓ تأكيد الدخول</button>
                <button type="button" data-att-reject-in="${id}" class="btn btn-xs btn-crimson">✕ رفض</button>
              </div>
            </div>`;
          }).join('')}
        </div>`;

    const pOutHtml = pOutIds.length === 0
      ? ''
      : `<div style="margin-top:8px;padding:10px;border-radius:10px;background:rgba(225,29,72,0.12);border:1px solid #fb7185;">
          <div class="xs bold" style="color:#fda4af;margin-bottom:6px;">🔴 طلبات انصراف بانتظار تأكيدك (${pOutIds.length}):</div>
          ${pOutIds.map(id => {
            const r = pOut[id];
            const w = (db.workers || []).find(x => x.id === id);
            const name = w ? w.name : id;
            const isPiece = w && Number(w.weeklyWageUsd || 0) <= 0;
            const infoTxt = r.missedCheckout
              ? `⚠️ نسي الانصراف (دخول ${r.checkInTime} — ${r.date})`
              : `دخول: <strong>${r.checkInTime}</strong> ← انصراف: <strong>${r.checkOutTime}</strong> | ${r.totalHours} س${r.overtimeHours > 0 ? ` (منها ${r.overtimeHours} س إضافي)` : ''}${isPiece ? ' • (بالقطعة: أجر 0)' : ''}`;
            return `<div style="padding:8px;border-radius:8px;background:#020617;border:1px solid #334155;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="xs"><strong>${name}</strong> — ${infoTxt}</div>
              <div style="display:flex;gap:6px;">
                <button type="button" data-att-approve-out="${id}" class="btn btn-xs btn-emerald">✓ تأكيد واعتماد</button>
                <button type="button" data-att-reject-out="${id}" class="btn btn-xs btn-crimson">✕ إلغاء</button>
              </div>
            </div>`;
          }).join('')}
        </div>`;

    const activeHtml = activeIds.length === 0
      ? `<div class="xs muted" style="margin-top:6px;">لا يوجد عمال معتمد دخولهم حالياً.</div>`
      : `<div style="margin-top:8px;" class="xs stack-sm">
          <div class="bold" style="color:#34d399;">🟢 متواجدون الآن (${activeIds.length}):</div>
          ${activeIds.map(id => {
            const w = (db.workers || []).find(x => x.id === id);
            const s = shifts[id];
            const name = w ? w.name : id;
            return `<div style="padding:7px 10px;border-radius:8px;background:#020617;border:1px solid #1e293b;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>🟢 <strong>${name}</strong> — <span style="color:#fbbf24;">دخول: ${s.checkInTime}</span></span>
              <button type="button" data-att-wa-remind="${id}" class="btn btn-xs btn-emerald">📲 تذكير واتساب</button>
            </div>`;
          }).join('')}
        </div>`;

    return `
      <div class="flex-between">
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:900;color:#34d399;">📍 تأكيدات الحضور والانصراف (GPS)</h3>
          <p class="xs muted" style="margin:3px 0 0;">يُحسب الدوام على وقت كبسة العامل (${ALLOWED_RADIUS_METERS}م) ولا يُعتمد إلا بتأكيدك</p>
        </div>
        <span class="badge ${pInIds.length + pOutIds.length > 0 ? 'badge-crimson' : 'badge-emerald'}">${pInIds.length + pOutIds.length} بانتظار التأكيد</span>
      </div>
      ${pInHtml}
      ${pOutHtml}
      ${activeHtml}
      <div style="margin-top:10px;padding-top:10px;border-top:1px solid #1e293b;">
        <div class="xs bold" style="color:#fbbf24;margin-bottom:6px;">⏰ تسجيل ساعات إضافية يدوياً (نفس سعر الساعة العادية):</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select id="${prefix}OtWorkerSel" class="sel" style="flex:1.5;min-width:130px;padding:7px;">
            ${(db.workers || []).map(w => `<option value="${w.id}">${w.name}</option>`).join('')}
          </select>
          <input id="${prefix}OtHoursInp" type="number" step="0.5" min="0.5" placeholder="الساعات" class="inp ltr" style="width:90px;padding:7px;" />
          <input id="${prefix}OtNoteInp" type="text" placeholder="ملاحظة (اختياري)" class="inp" style="flex:1.2;min-width:120px;padding:7px;" />
          <button type="button" data-att-add-ot="${prefix}" class="btn btn-sm btn-gold">+ إضافة إضافي</button>
        </div>
      </div>
    `;
  }

  function bindAdminActions(container) {
    const db = getDb();
    if (!db || !container) return;

    container.querySelectorAll('[data-att-approve-in]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.attApproveIn;
        const pIn = loadPendingIn();
        const r = pIn[id];
        if (!r) return;
        const shifts = loadShifts();
        shifts[id] = {
          date: r.date,
          checkInIso: r.checkInIso,
          checkInTime: r.checkInTime,
          distance: r.distance || 0
        };
        delete pIn[id];
        saveShifts(shifts);
        savePendingIn(pIn);
        toast(`✓ تم تأكيد دخول العامل (الوقت المعتمد: ${r.checkInTime})`);
        refreshAllAttendanceBoxes();
      };
    });

    container.querySelectorAll('[data-att-reject-in]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.attRejectIn;
        const pIn = loadPendingIn();
        delete pIn[id];
        savePendingIn(pIn);
        toast('تم رفض طلب الدخول');
        refreshAllAttendanceBoxes();
      };
    });

    container.querySelectorAll('[data-att-approve-out]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.attApproveOut;
        const pOut = loadPendingOut();
        const r = pOut[id];
        if (!r) return;
        const worker = (db.workers || []).find(x => x.id === id);
        if (worker) {
          if (!Array.isArray(worker.logs)) worker.logs = [];
          if (r.missedCheckout) {
            worker.logs.unshift({
              id: 'WL-MISS-' + Date.now(),
              date: r.date,
              type: 'hours',
              hours: 0,
              startTime: r.checkInTime || '',
              endTime: '—',
              amountUsd: 0,
              note: `⚠️ نسي تسجيل انصراف (دخول ${r.checkInTime || ''}) — تمت المراجعة من الإدارة`
            });
          } else {
            const rates = computeRates(worker);
            const regularEarned = rates.weekly > 0 ? Number((r.regularHours * rates.hourRate).toFixed(2)) : 0;
            const overtimeEarned = rates.weekly > 0 ? Number((r.overtimeHours * rates.hourRate * OVERTIME_MULTIPLIER).toFixed(2)) : 0;

            worker.logs.unshift({
              id: 'WL-GPS-' + Date.now(),
              date: r.date,
              type: 'hours',
              hours: r.regularHours,
              startTime: r.checkInTime,
              endTime: r.checkOutTime,
              amountUsd: regularEarned,
              note: `حضور وانصراف معتمد (GPS) من ${r.checkInTime} إلى ${r.checkOutTime}${r.overtimeHours > 0 ? ' (دوام رسمي)' : ''}`
            });

            if (r.overtimeHours > 0) {
              worker.logs.unshift({
                id: 'WL-OT-' + (Date.now() + 1),
                date: r.date,
                type: 'hours',
                hours: r.overtimeHours,
                startTime: r.checkInTime,
                endTime: r.checkOutTime,
                amountUsd: overtimeEarned,
                note: `⏰ إضافي تلقائي معتمد (GPS): ${r.overtimeHours} س فوق الدوام الرسمي (بنفس سعر الساعة)`
              });
            }
          }
        }
        delete pOut[id];
        savePendingOut(pOut);
        saveDbAndRender();
        toast('✓ تم تأكيد واعتماد الانصراف في حساب العامل');
        refreshAllAttendanceBoxes();
      };
    });

    container.querySelectorAll('[data-att-reject-out]').forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.attRejectOut;
        const pOut = loadPendingOut();
        delete pOut[id];
        savePendingOut(pOut);
        toast('تم إلغاء طلب الانصراف');
        refreshAllAttendanceBoxes();
      };
    });

    container.querySelectorAll('[data-att-wa-remind]').forEach(btn => {
      btn.onclick = () => {
        const w = (db.workers || []).find(x => x.id === btn.dataset.attWaRemind);
        openWhatsappReminder(w);
      };
    });

    container.querySelectorAll('[data-att-add-ot]').forEach(btn => {
      btn.onclick = () => {
        const prefix = btn.dataset.attAddOt;
        const workerId = document.getElementById(prefix + 'OtWorkerSel').value;
        const hours = Number(document.getElementById(prefix + 'OtHoursInp').value || 0);
        const noteRaw = (document.getElementById(prefix + 'OtNoteInp').value || '').trim();
        if (!workerId || hours <= 0) {
          toast('اختر العامل وأدخل عدد الساعات الإضافية');
          return;
        }
        const worker = (db.workers || []).find(x => x.id === workerId);
        if (!worker) return;
        const rates = computeRates(worker);
        const earned = rates.weekly > 0 ? Number((hours * rates.hourRate * OVERTIME_MULTIPLIER).toFixed(2)) : 0;
        if (!Array.isArray(worker.logs)) worker.logs = [];
        worker.logs.unshift({
          id: 'WL-OT-' + Date.now(),
          date: getTodayIso(),
          type: 'hours',
          hours,
          amountUsd: earned,
          note: `⏰ إضافي يدوي (${hours} س)${noteRaw ? ' — ' + noteRaw : ''}`
        });
        document.getElementById(prefix + 'OtHoursInp').value = '';
        document.getElementById(prefix + 'OtNoteInp').value = '';
        saveDbAndRender();
        toast(`✓ تم تسجيل ${hours} ساعة إضافية لـ ${worker.name}`);
      };
    });
  }

  function refreshAllAttendanceBoxes() {
    const adminBox = document.getElementById('laithAdminHubAttendanceBox');
    if (adminBox) {
      adminBox.innerHTML = buildAdminAttendanceHtml('adm');
      bindAdminActions(adminBox);
    }
    const payrollBox = document.getElementById('laithAttendanceBox');
    if (payrollBox) {
      const session = getSession();
      if (session && session.type === 'worker') {
        updateWorkerAttendanceUi();
      } else if (session) {
        payrollBox.innerHTML = buildAdminAttendanceHtml('pay');
        bindAdminActions(payrollBox);
      }
    }
  }

  // ===== حقن الصندوق في «بوابة العمال» =====
  function mountPayrollBox() {
    const payrollView = document.getElementById('payrollView');
    if (!payrollView || payrollView.classList.contains('hidden')) return;
    const session = getSession();
    const db = getDb();
    if (!session || !db || !Array.isArray(db.workers)) return;

    const existing = document.getElementById('laithAttendanceBox');
    if (existing) {
      if (session.type === 'worker') updateWorkerAttendanceUi();
      else {
        existing.innerHTML = buildAdminAttendanceHtml('pay');
        bindAdminActions(existing);
      }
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
            <p class="xs muted" style="margin:3px 0 0;">جرمانا • النطاق: ${ALLOWED_RADIUS_METERS} متر • يتطلب تأكيد الإدارة للدخول والخروج</p>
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
      box.innerHTML = buildAdminAttendanceHtml('pay');
    }

    const firstChild = payrollView.firstElementChild;
    if (firstChild && firstChild.nextSibling) payrollView.insertBefore(box, firstChild.nextSibling);
    else payrollView.appendChild(box);

    if (session.type === 'worker') {
      document.getElementById('attCheckInBtn').onclick = () => handleCheckIn(session.workerId);
      document.getElementById('attCheckOutBtn').onclick = () => handleCheckOut(session.workerId);
      updateWorkerAttendanceUi();
    } else {
      bindAdminActions(box);
    }
  }

  // ===== حقن الصندوق في «أدوات الإدارة / الإدارة العامة» حتى ما تحتاج تفوت بوابة العمال =====
  function mountAdminHubBox() {
    const adminHub = document.getElementById('adminHubView');
    if (!adminHub || adminHub.classList.contains('hidden')) return;
    const session = getSession();
    if (!session || session.type !== 'admin') return;

    const existing = document.getElementById('laithAdminHubAttendanceBox');
    if (existing) {
      existing.innerHTML = buildAdminAttendanceHtml('adm');
      bindAdminActions(existing);
      return;
    }

    const box = document.createElement('div');
    box.id = 'laithAdminHubAttendanceBox';
    box.className = 'panel panel-gold stack-sm';
    box.style.cssText = 'padding:16px;margin-bottom:14px;border:1.5px solid #10b981;background:#0b1220;';
    box.innerHTML = buildAdminAttendanceHtml('adm');

    const ordersTab = document.getElementById('adminTabOrders');
    if (ordersTab && ordersTab.parentElement) {
      ordersTab.insertBefore(box, ordersTab.firstChild);
    } else {
      adminHub.appendChild(box);
    }
    bindAdminActions(box);
  }

  // ===== تحديث شارة «الإدارة العامة» بالصفحة الرئيسية لعدد الطلبات المعلقة =====
  function updateLauncherBadge() {
    const { total } = getPendingCounts();
    const adminCard = document.querySelector('[data-launch-key="admin"] .launcher-count-pill');
    if (!adminCard) return;
    const existingTag = document.getElementById('laithAttLauncherTag');
    if (total > 0) {
      if (!existingTag) {
        const sp = document.createElement('span');
        sp.id = 'laithAttLauncherTag';
        sp.className = 'badge badge-crimson';
        sp.style.cssText = 'margin-right:6px;font-size:11px;';
        sp.textContent = `📍 ${total} دوام`;
        adminCard.parentElement.appendChild(sp);
      } else {
        existingTag.textContent = `📍 ${total} دوام`;
      }
    } else if (existingTag) {
      existingTag.remove();
    }
  }

  function updateWorkerAttendanceUi() {
    const session = getSession();
    if (!session || session.type !== 'worker') return;
    const badge = document.getElementById('attStatusBadge');
    const info = document.getElementById('attActiveInfo');
    const banner = document.getElementById('att6pmBanner');
    const inBtn = document.getElementById('attCheckInBtn');
    const outBtn = document.getElementById('attCheckOutBtn');
    if (!badge || !info || !inBtn || !outBtn) return;

    const shifts = loadShifts();
    const pIn = loadPendingIn();
    const pOut = loadPendingOut();
    const cur = shifts[session.workerId];
    const isAfter6 = new Date().getHours() >= REMINDER_HOUR;

    if (pIn[session.workerId]) {
      badge.className = 'badge badge-gold';
      badge.textContent = '⏳ بانتظار تأكيد الدخول';
      info.textContent = `تم إرسال طلب دخولك الساعة ${pIn[session.workerId].checkInTime} — بانتظار موافقة أبو ليث`;
      if (banner) banner.classList.add('hidden');
      inBtn.disabled = true; inBtn.style.opacity = '0.5';
      outBtn.disabled = true; outBtn.style.opacity = '0.5';
    } else if (pOut[session.workerId]) {
      badge.className = 'badge badge-gold';
      badge.textContent = '⏳ بانتظار تأكيد الانصراف';
      info.textContent = `تم إرسال طلب انصرافك (${pOut[session.workerId].checkInTime} ← ${pOut[session.workerId].checkOutTime}) — بانتظار موافقة أبو ليث`;
      if (banner) banner.classList.add('hidden');
      inBtn.disabled = true; inBtn.style.opacity = '0.5';
      outBtn.disabled = true; outBtn.style.opacity = '0.5';
    } else if (cur && cur.checkInIso) {
      badge.className = 'badge badge-emerald';
      badge.textContent = '🟢 داخل الدوام (معتمد)';
      info.textContent = `وقت الدخول المعتمد اليوم: ${cur.checkInTime} (${cur.date})`;
      if (banner) banner.classList.toggle('hidden', !isAfter6);
      inBtn.disabled = true; inBtn.style.opacity = '0.5';
      outBtn.disabled = false; outBtn.style.opacity = '1';
    } else {
      badge.className = 'badge badge-gold';
      badge.textContent = 'غير مسجّل دخول';
      info.textContent = '';
      if (banner) banner.classList.add('hidden');
      inBtn.disabled = false; inBtn.style.opacity = '1';
      outBtn.disabled = true; outBtn.style.opacity = '0.5';
    }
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
        const pIn = loadPendingIn();
        pIn[workerId] = {
          workerId,
          date: getTodayIso(),
          checkInIso: now.toISOString(),
          checkInTime: formatTimeHHMM(now),
          distance: dist
        };
        savePendingIn(pIn);
        setMsg(`✓ تم إرسال طلب الدخول الساعة ${formatTimeHHMM(now)} (بانتظار تأكيد أبو ليث).`, false);
        toast('✓ تم إرسال طلب دخولك للإدارة');
        updateWorkerAttendanceUi();
      },
      errMsg => { setMsg('⚠️ ' + errMsg, true); toast(errMsg); }
    );
  }

  function handleCheckOut(workerId) {
    setMsg('⏳ جاري التحقق من الموقع (GPS)...', false);
    verifyLocation(
      dist => {
        const db = getDb();
        const worker = db && Array.isArray(db.workers) ? db.workers.find(x => x.id === workerId) : null;
        const shifts = loadShifts();
        const cur = shifts[workerId];
        if (!worker || !cur || !cur.checkInIso) {
          setMsg('⚠️ لا يوجد تسجيل دخول معتمد.', true);
          return;
        }
        const now = new Date();
        const start = new Date(cur.checkInIso);
        const totalHours = Math.max(0.1, Number(((now - start) / (1000 * 60 * 60)).toFixed(2)));
        const rates = computeRates(worker);
        const regularHours = Number(Math.min(totalHours, rates.hours).toFixed(2));
        const overtimeHours = Number(Math.max(0, totalHours - rates.hours).toFixed(2));

        const pOut = loadPendingOut();
        pOut[workerId] = {
          workerId,
          date: cur.date || getTodayIso(),
          checkInIso: cur.checkInIso,
          checkInTime: cur.checkInTime,
          checkOutIso: now.toISOString(),
          checkOutTime: formatTimeHHMM(now),
          totalHours,
          regularHours,
          overtimeHours,
          missedCheckout: false,
          distance: dist
        };
        delete shifts[workerId];
        saveShifts(shifts);
        savePendingOut(pOut);

        setMsg(`✓ تم إرسال طلب الانصراف (${totalHours} س) — بانتظار تأكيد أبو ليث.`, false);
        toast('✓ تم إرسال طلب انصرافك للإدارة');
        updateWorkerAttendanceUi();
      },
      errMsg => { setMsg('⚠️ ' + errMsg, true); toast(errMsg); }
    );
  }


  // ===== ربط الإشعار مباشرةً بزر «أدوات الإدارة» العلوي + نافذة تأكيد سريعة من أي شاشة =====
  function ensureAdminToolsModal() {
    let modal = document.getElementById('laithAttQuickModalBackdrop');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'laithAttQuickModalBackdrop';
    modal.className = 'modal-backdrop hidden';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(3,5,10,0.88);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:14px;overflow-y:auto;';
    modal.innerHTML = `
      <div class="panel panel-gold modal-card stack-sm" style="width:100%;max-width:640px;max-height:88vh;overflow-y:auto;padding:18px;border:1.5px solid #10b981;background:#0b1220;">
        <div class="flex-between" style="padding-bottom:8px;border-bottom:1px solid #1e293b;">
          <strong style="font-size:15px;color:#34d399;">📍 تأكيدات الحضور والانصراف (أدوات الإدارة)</strong>
          <button type="button" id="closeLaithAttQuickModalBtn" class="btn btn-xs btn-ghost">✕ إغلاق</button>
        </div>
        <div id="laithAttQuickModalBody" class="stack-sm"></div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#closeLaithAttQuickModalBtn').onclick = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
    return modal;
  }

  function openAdminToolsAttendanceModal() {
    const modal = ensureAdminToolsModal();
    const body = modal.querySelector('#laithAttQuickModalBody');
    body.innerHTML = buildAdminAttendanceHtml('mdl');
    bindAdminActions(body);
    modal.classList.remove('hidden');
  }

  function syncAdminToolsHeaderButton() {
    const session = getSession();
    if (!session || session.type !== 'admin') return;

    const { total } = getPendingCounts();
    const buttons = Array.from(document.querySelectorAll('#topHeader button, header button'));
    const adminToolsBtn = buttons.find(b => b.textContent && b.textContent.includes('أدوات الإدارة'));

    // تحديث شارة العدد على زر «أدوات الإدارة» نفسه
    if (adminToolsBtn) {
      let badge = adminToolsBtn.querySelector('.laith-att-tools-badge');
      if (total > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'laith-att-tools-badge';
          badge.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;margin-right:5px;border-radius:999px;background:#e11d48;color:#fff;font-size:10px;font-weight:900;';
          adminToolsBtn.appendChild(badge);
        }
        badge.textContent = total;
      } else if (badge) {
        badge.remove();
      }

      // إضافة زر سريع «📍 الحضور» جنب زر «أدوات الإدارة» ليفتح نافذة التأكيد فوراً من أي صفحة
      if (!document.getElementById('laithQuickAttTopBtn') && adminToolsBtn.parentElement) {
        const qBtn = document.createElement('button');
        qBtn.id = 'laithQuickAttTopBtn';
        qBtn.type = 'button';
        qBtn.className = 'btn btn-sm btn-emerald';
        qBtn.style.cssText = 'display:inline-flex;align-items:center;gap:5px;';
        qBtn.innerHTML = `📍 الحضور <span id="laithQuickAttTopBadge" class="${total > 0 ? '' : 'hidden'}" style="display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#e11d48;color:#fff;font-size:10px;font-weight:900;">${total}</span>`;
        qBtn.onclick = openAdminToolsAttendanceModal;
        adminToolsBtn.insertAdjacentElement('afterend', qBtn);
      } else {
        const topBadge = document.getElementById('laithQuickAttTopBadge');
        if (topBadge) {
          topBadge.textContent = total;
          topBadge.classList.toggle('hidden', total <= 0);
        }
      }
    }

    // تحديث جسم المودال إذا كان مفتوحاً
    const modal = document.getElementById('laithAttQuickModalBackdrop');
    if (modal && !modal.classList.contains('hidden')) {
      const body = modal.querySelector('#laithAttQuickModalBody');
      if (body) {
        body.innerHTML = buildAdminAttendanceHtml('mdl');
        bindAdminActions(body);
      }
    }
  }

  function tick() {
    cleanupStaleShifts();
    check6PmReminder();
    mountPayrollBox();
    mountAdminHubBox();
    updateLauncherBadge();
    syncAdminToolsHeaderButton();
  }

  setInterval(tick, 1500);
  setTimeout(tick, 600);
})();
