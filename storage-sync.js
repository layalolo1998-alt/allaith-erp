(function () {
  'use strict';

  const SUPA_URL = 'https://wcfzoxiuzuyodqbgorir.supabase.co';
  const SUPA_KEY = 'sb_publishable_iY_2O1xpOGROdWaL0HleZA_ADayU_wu';

  window.SUPABASE_URL = SUPA_URL;
  window.SUPABASE_KEY = SUPA_KEY;

  // نترك الصور المضغوطة تتزامن مباشرة مع جدول البيانات workshop_sync
  // حتى تظهر فوراً في كل الموبايلات بدون أخطاء صلاحيات Storage أو روابط مكسورة
  window.stripBase64ImagesToStorage = async function (ordersList) {
    return ordersList;
  };
})();
/* === المزامنة الشاملة التلقائية لجميع الـ 12 قسم + صور الأيقونات (posterPhotos) === */
(function () {
  const SUPA_URL = 'https://wcfzoxiuzuyodqbgorir.supabase.co';
  const SUPA_KEY = 'sb_publishable_iY_2O1xpOGROdWaL0HleZA_ADayU_wu';
  const ROW_ID = 'allaith_erp_main_state';
  const POSTER_KEY = 'al_laith_royal_erp_v3_posters';
  const LOGO_KEY = 'al_laith_royal_erp_v3_logo';
  const DB_STORAGE_KEY = 'al_laith_royal_erp_v3_db';

  async function syncPostersAndAllNow(mode) {
    try {
      const headers = {
        'apikey': SUPA_KEY,
        'Authorization': 'Bearer ' + SUPA_KEY,
        'Content-Type': 'application/json'
      };

      // سحب أحدث نسخة من Supabase
      const getRes = await fetch(
        `${SUPA_URL}/rest/v1/workshop_sync?id=eq.${encodeURIComponent(ROW_ID)}&select=payload,updated_at`,
        { method: 'GET', headers }
      );
      if (!getRes.ok) return;
      const rows = await getRes.json();
      const cloudPayload = (Array.isArray(rows) && rows[0] && rows[0].payload) ? rows[0].payload : {};

      if (mode === 'push') {
        const localPosters = JSON.parse(localStorage.getItem(POSTER_KEY) || '{}');
        const localLogo = localStorage.getItem(LOGO_KEY);
        const localDb = JSON.parse(localStorage.getItem(DB_STORAGE_KEY) || 'null');

        const mergedPayload = {
          db: localDb || cloudPayload.db,
          customLogo: (localLogo && localLogo.length < 300000) ? localLogo : (cloudPayload.customLogo || null),
          posterPhotos: Object.keys(localPosters).length > 0 ? localPosters : (cloudPayload.posterPhotos || {})
        };

        await fetch(`${SUPA_URL}/rest/v1/workshop_sync?on_conflict=id`, {
          method: 'POST',
          headers: { ...headers, 'Prefer': 'resolution=merge-duplicates' },
          body: JSON.stringify([{
            id: ROW_ID,
            payload: mergedPayload,
            updated_at: new Date().toISOString()
          }])
        });
      } else {
        let needsReload = false;
        if (cloudPayload.posterPhotos && typeof cloudPayload.posterPhotos === 'object') {
          const nextP = JSON.stringify(cloudPayload.posterPhotos);
          if (Object.keys(cloudPayload.posterPhotos).length > 0 && localStorage.getItem(POSTER_KEY) !== nextP) {
            localStorage.setItem(POSTER_KEY, nextP);
            needsReload = true;
          }
        }
        if (cloudPayload.customLogo && localStorage.getItem(LOGO_KEY) !== cloudPayload.customLogo) {
          localStorage.setItem(LOGO_KEY, cloudPayload.customLogo);
          needsReload = true;
        }
        if (cloudPayload.db && typeof cloudPayload.db === 'object') {
          const nextDb = JSON.stringify(cloudPayload.db);
          if (localStorage.getItem(DB_STORAGE_KEY) !== nextDb) {
            localStorage.setItem(DB_STORAGE_KEY, nextDb);
            needsReload = true;
          }
        }
        if (needsReload) {
          window.dispatchEvent(new Event('storage'));
        }
      }
    } catch (e) {}
  }

  // مراقبة أي حفظ محلي لصور الأيقونات ورفعه فوراً للسحابة
  const origSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    origSetItem.apply(this, arguments);
    if (key === POSTER_KEY || key === LOGO_KEY || key === DB_STORAGE_KEY) {
      setTimeout(() => syncPostersAndAllNow('push'), 400);
    }
  };

  // سحب تلقائي أول ما يفتح التطبيق وكل 15 ثانية
  setTimeout(() => syncPostersAndAllNow('pull'), 800);
  setInterval(() => {
    if (!document.hidden) syncPostersAndAllNow('pull');
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncPostersAndAllNow('pull');
  });
})();
