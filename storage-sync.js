(function () {
  'use strict';

  const SUPA_URL = 'https://wcfzoxiuzuyodqbgorir.supabase.co';
  const SUPA_KEY = 'sb_publishable_iY_2O1xpOGROdWaL0HleZA_ADayU_wu';
  const STORAGE_BUCKET = 'workshop-media';

  window.SUPABASE_URL = SUPA_URL;
  window.SUPABASE_KEY = SUPA_KEY;

  async function compressImageBeforeUpload(file, maxWidth = 1280, quality = 0.72) {
    if (!file || !file.type || !file.type.startsWith('image/')) return file;
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxWidth) { h = Math.round((h * maxWidth) / w); w = maxWidth; }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (!blob) return resolve(file);
            resolve(new File([blob], (file.name || 'image.jpg').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }));
          }, 'image/jpeg', quality);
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
    const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
    const bstr = atob(arr[1]);
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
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
    if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
    return `${SUPA_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
  }

  window.uploadToWorkshopStorage = uploadToWorkshopStorage;
  window.compressImageBeforeUpload = compressImageBeforeUpload;

  window.stripBase64ImagesToStorage = async function (ordersList) {
    if (!Array.isArray(ordersList)) return ordersList;
    for (const order of ordersList) {
      if (!order || !Array.isArray(order.media)) continue;
      for (let i = 0; i < order.media.length; i++) {
        const m = order.media[i];
        if (m && typeof m.url === 'string' && m.url.startsWith('data:')) {
          try {
            m.url = await uploadToWorkshopStorage(m.url, m.type === 'video' ? 'videos' : 'orders', m.name || '');
          } catch (e) {}
        }
      }
    }
    return ordersList;
  };
})();
