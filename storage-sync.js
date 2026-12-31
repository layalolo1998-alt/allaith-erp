(function () {
  'use strict';

  const SUPA_URL = 'https://wcfzoxiuzuyodqbgorir.supabase.co';
  const SUPA_KEY = 'sb_publishable_iY_2O1xpOGROdWaL0HleZA_ADayU_wu';
  const ROW_ID = 'allaith_erp_main_state';
  const DB_KEY = 'al_laith_royal_erp_v3_db';
  const LOGO_KEY = 'al_laith_royal_erp_v3_logo';
  const POSTER_KEY = 'al_laith_royal_erp_v3_posters';

  window.SUPABASE_URL = SUPA_URL;
  window.SUPABASE_KEY = SUPA_KEY;

  window.stripBase64ImagesToStorage = async function (ordersList) {
    return ordersList;
  };

  let busy = false;
  let lastUpdatedAt = '';
  let lastPushTime = 0;

  function makeHeaders(extra) {
    return Object.assign({
      'apikey': SUPA_KEY,
      'Authorization': 'Bearer ' + SUPA_KEY,
      'Content-Type': 'application/json'
    }, extra || {});
  }

  function updatePill(mode, text) {
    const pill = document.getElementById('firebaseSyncPill');
    if (!pill) return;
    const cls = mode === 'ok' ? 'badge-emerald' : mode === 'syncing' ? 'badge-gold' : 'badge-sky';
    pill.className = 'badge ' + cls;
    pill.textContent = text;
  }

  // رفع هادئ للـ posterPhotos أو الشعار عند تغييرهما فقط
  async function pushPostersOnly() {
    if (busy || Date.now() - lastPushTime < 1500) return;
    busy = true;
    lastPushTime = Date.now();
    try {
      const getRes = await fetch(
        `${SUPA_URL}/rest/v1/workshop_sync?id=eq.${encodeURIComponent(ROW_ID)}&select=payload`,
        { method: 'GET', headers: makeHeaders() }
      );
      if (!getRes.ok) return;
      const rows = await getRes.json();
      const cloudPayload = (Array.isArray(rows) && rows[0] && rows[0].payload) ? rows[0].payload : {};

      const localPosters = JSON.parse(localStorage.getItem(POSTER_KEY) || '{}');
      const localLogo = localStorage.getItem(LOGO_KEY);

      const mergedPayload = Object.assign({}, cloudPayload, {
        posterPhotos: Object.keys(localPosters).length > 0 ? localPosters : (cloudPayload.posterPhotos || {}),
        customLogo: (localLogo && localLogo.length < 300000) ? localLogo : (cloudPayload.customLogo || null)
      });

      const newUpdatedAt = new Date().toISOString();
      const postRes = await fetch(`${SUPA_URL}/rest/v1/workshop_sync?on_conflict=id`, {
        method: 'POST',
        headers: makeHeaders({ 'Prefer': 'resolution=merge-duplicates' }),
        body: JSON.stringify([{
          id: ROW_ID,
          payload: mergedPayload,
          updated_at: newUpdatedAt
        }])
      });

      if (postRes.ok) {
        lastUpdatedAt = newUpdatedAt;
        updatePill('ok', '☁️ متزامن');
      }
    } catch (e) {
    } finally {
      busy = false;
    }
  }

  // سحب ذكي: يفحص updated_at فقط (أقل من 100 بايت) ولا يسحب payload إلا عند وجود تحديث حقيقي
  async function pullClean() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      // 1) فحص خفيف جداً للتاريخ فقط
      const checkRes = await fetch(
        `${SUPA_URL}/rest/v1/workshop_sync?id=eq.${encodeURIComponent(ROW_ID)}&select=updated_at`,
        { method: 'GET', headers: makeHeaders() }
      );
      if (!checkRes.ok) return;
      const checkRows = await checkRes.json();
      if (!Array.isArray(checkRows) || !checkRows[0]) return;

      const cloudUpdatedAt = String(checkRows[0].updated_at || '');
      if (cloudUpdatedAt && cloudUpdatedAt === lastUpdatedAt) {
        updatePill('ok', '☁️ متزامن');
        return; // ما في أي تغيير بالسحابة — صفر استهلاك!
      }

      // 2) يوجد تحديث حقيقي -> نسحب الـ payload الآن فقط
      const res = await fetch(
        `${SUPA_URL}/rest/v1/workshop_sync?id=eq.${encodeURIComponent(ROW_ID)}&select=payload,updated_at`,
        { method: 'GET', headers: makeHeaders() }
      );
      if (!res.ok) return;
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows[0] || !rows[0].payload) return;

      const row = rows[0];
      lastUpdatedAt = String(row.updated_at || cloudUpdatedAt);

      let changed = false;
      const p = row.payload;

      if (p.posterPhotos && typeof p.posterPhotos === 'object' && Object.keys(p.posterPhotos).length > 0) {
        const nextPosters = JSON.stringify(p.posterPhotos);
        if (origGetItem.call(localStorage, POSTER_KEY) !== nextPosters) {
          origSetItem.call(localStorage, POSTER_KEY, nextPosters);
          changed = true;
        }
      }

      if (p.customLogo && typeof p.customLogo === 'string') {
        if (origGetItem.call(localStorage, LOGO_KEY) !== p.customLogo) {
          origSetItem.call(localStorage, LOGO_KEY, p.customLogo);
          changed = true;
        }
      }

      if (p.db && typeof p.db === 'object' && Array.isArray(p.db.orders)) {
        const hasCloudData = p.db.orders.length > 0 || (Array.isArray(p.db.purchases) && p.db.purchases.length > 0);
        if (hasCloudData) {
          const nextDb = JSON.stringify(p.db);
          if (origGetItem.call(localStorage, DB_KEY) !== nextDb) {
            origSetItem.call(localStorage, DB_KEY, nextDb);
            changed = true;
          }
        }
      }

      updatePill('ok', '☁️ متزامن');

      if (changed) {
        window.dispatchEvent(new Event('storage'));
      }
    } catch (e) {
    } finally {
      busy = false;
    }
  }

  const origSetItem = Storage.prototype.setItem;
  const origGetItem = Storage.prototype.getItem;
  Storage.prototype.setItem = function (key, value) {
    origSetItem.apply(this, arguments);
    if (key === POSTER_KEY || key === LOGO_KEY) {
      setTimeout(pushPostersOnly, 400);
    }
  };

  setTimeout(pullClean, 1500);
  setInterval(pullClean, 30000); // كل 30 ثانية فحص خفيف جداً (~100 بايت)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pullClean();
  });
})();
