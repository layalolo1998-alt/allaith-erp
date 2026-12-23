/* === نظام التخزين الخارجي والمزامنة الخفيفة - معمل الليث لتصنيع المفروشات === */
(function () {
  'use strict';

  const SUPA_URL = 'https://wcfzoxluzuyodqbgorir.supabase.co';
  const SUPA_KEY = 'sb_publishable_1Y_201xp0GROdWaL0HleZA_ADayU_wu';
  const STORAGE_BUCKET = 'workshop-media';

  window.SUPABASE_URL = SUPA_URL;
  window.SUPABASE_ANON_KEY = SUPA_KEY;
  window.SUPABASE_KEY = SUPA_KEY;

  async function compressImageBeforeUpload(file, maxWidth = 1280, quality = 0.72) {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob) return resolve(file);
              const safeName = (file.name || 'image.jpg').replace(/\.[^.]+$/, '') + '.jpg';
              resolve(new File([blob], safeName, { type: 'image/jpeg' }));
            },
            'image/jpeg',
            quality
          );
        };
        img.onerror = () => resolve(file);
        img.src = e.target.result;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  }

  function dataUrlToFile(dataUrl, fallbackName = 'media.jpg') {
    const arr = dataUrl.split(',');
    const mimeMatch = arr[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new File([u8arr], fallbackName, { type: mime });
  }

  async function uploadToWorkshopStorage(fileOrDataUrl, folder = 'orders', customName = '') {
    let fileToUpload = fileOrDataUrl;
    if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
      const ext = fileOrDataUrl.startsWith('data:video/') ? 'mp4' : 'jpg';
      fileToUpload = dataUrlToFile(fileOrDataUrl, customName || `media_${Date.now()}.${ext}`);
    }
    if (fileToUpload && fileToUpload.type && fileToUpload.type.startsWith('image/')) {
      fileToUpload = await compressImageBeforeUpload(fileToUpload);
    }

    const baseName = (fileToUpload.name || 'media.bin').replace(/[^a-zA-Z0-9._-]/g, '');
    const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${baseName}`;

    const res = await fetch(`${SUPA_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPA_KEY,
        Authorization: `Bearer ${SUPA_KEY}`,
        'Content-Type': fileToUpload.type || 'application/octet-stream',
        'x-upsert': 'true'
      },
      body: fileToUpload
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Storage upload failed (${res.status}): ${errText}`);
    }

    return `${SUPA_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
  }

  window.uploadToWorkshopStorage = uploadToWorkshopStorage;
  window.compressImageBeforeUpload = compressImageBeforeUpload;

  // تحويل كل الصور/الرسومات/الفيديوهات داخل order.media إلى روابط خارجية خفيفة
  window.stripBase64ImagesToStorage = async function (ordersList) {
    if (!Array.isArray(ordersList)) return ordersList;
    for (const order of ordersList) {
      if (!order || !Array.isArray(order.media)) continue;
      for (let i = 0; i < order.media.length; i++) {
        const m = order.media[i];
        if (m && typeof m.url === 'string' && m.url.startsWith('data:')) {
          try {
            const folder = m.type === 'video' ? 'videos' : 'orders';
            const uploadedUrl = await uploadToWorkshopStorage(m.url, folder, m.name || '');
            m.url = uploadedUrl;
          } catch (e) {
            console.warn('تعذر رفع ملف للتخزين الخارجي:', e.message);
          }
        }
      }
    }
    return ordersList;
  };

  // تشخيص فوري لأي خطأ شبكة مع Supabase وعرضه مكان كلمة "حفظ محلي"
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (...args) {
    const urlStr = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
    const isSupaSync = urlStr.includes('workshop_sync');
    try {
      const response = await origFetch(...args);
      if (isSupaSync && !response.ok) {
        const pill = document.getElementById('firebaseSyncPill');
        if (pill) {
          pill.className = 'badge badge-crimson';
          pill.textContent = 'خطأ ' + response.status;
        }
      }
      return response;
    } catch (err) {
      if (isSupaSync) {
        setTimeout(() => {
          const pill = document.getElementById('firebaseSyncPill');
          if (pill) {
            pill.className = 'badge badge-crimson';
            pill.textContent = 'خطأ شبكة: ' + (err && err.message ? err.message : 'فشل الاتصال');
          }
        }, 50);
      }
      throw err;
    }
  };
})();
