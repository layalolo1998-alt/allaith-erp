/* === نظام التخزين الخارجي والمزامنة الخفيفة - معمل الليث === */
const STORAGE_BUCKET = 'workshop-media';

// دالة ضغط الصور تلقائياً قبل الرفع (لتوفير المساحة وتسريع التحميل)
async function compressImageBeforeUpload(file, maxWidth = 1280, quality = 0.72) {
  if (!file || !file.type.startsWith('image/')) return file;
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
            resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' }));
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

// تحويل رسمة الكانفاس (DataURL) إلى ملف جاهز للرفع
function dataUrlToFile(dataUrl, filename = 'sketch.jpg') {
  const arr = dataUrl.split(',');
  const mime = arr[0].match(/:(.*?);/)[1] || 'image/jpeg';
  const bstr = atob(arr[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) u8arr[n] = bstr.charCodeAt(n);
  return new File([u8arr], filename, { type: mime });
}

// رفع ملف (صورة / فيديو / رسمة) إلى Supabase Storage وإرجاع الرابط العام فقط
async function uploadToWorkshopStorage(fileOrDataUrl, folder = 'orders') {
  const supaUrl = (window.SUPABASE_URL || localStorage.getItem('supa_url') || '').replace(/\/$/, '');
  const supaKey = window.SUPABASE_ANON_KEY || localStorage.getItem('supa_key') || '';
  if (!supaUrl || !supaKey) {
    throw new Error('لم يتم ضبط رابط أو مفتاح Supabase');
  }

  let fileToUpload = fileOrDataUrl;
  if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
    fileToUpload = dataUrlToFile(fileOrDataUrl, `sketch_${Date.now()}.jpg`);
  }
  fileToUpload = await compressImageBeforeUpload(fileToUpload);

  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${(fileToUpload.name || 'media').replace(/[^a-zA-Z0-9._-]/g, '')}`;
  const path = `${folder}/${safeName}`;

  const res = await fetch(`${supaUrl}/storage/v1/object/${STORAGE_BUCKET}/${path}`, {
    method: 'POST',
    headers: {
      apikey: supaKey,
      Authorization: `Bearer ${supaKey}`,
      'Content-Type': fileToUpload.type || 'application/octet-stream',
      'x-upsert': 'true'
    },
    body: fileToUpload
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`فشل رفع الملف: ${errText}`);
  }

  // إرجاع الرابط المباشر الخفيف فقط لتخزينه في قاعدة البيانات
  return `${supaUrl}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
}

window.uploadToWorkshopStorage = uploadToWorkshopStorage;
window.compressImageBeforeUpload = compressImageBeforeUpload;
