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
