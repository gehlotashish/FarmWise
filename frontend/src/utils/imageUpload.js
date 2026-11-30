/**
 * Browser image compression helper for AI Crop Doctor uploads.
 * Resizes images cleanly so uploads are fast over rural mobile connections while keeping leaf detail.
 */

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const renderScaledDataUrl = (img, maxDimension, quality) => {
  const { width, height } = img;
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const targetWidth = Math.max(1, Math.round(width * scale));
  const targetHeight = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ब्राउज़र में तस्वीर प्रोसेस नहीं हो सकी।');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  return canvas.toDataURL('image/jpeg', quality);
};

export const prepareCropDoctorImage = (file) => new Promise((resolve, reject) => {
  if (!file) {
    reject(new Error('कृपया फसल की तस्वीर चुनें।'));
    return;
  }

  if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
    reject(new Error('केवल JPG, PNG या WEBP तस्वीर ही अपलोड करें।'));
    return;
  }

  if (file.size > 12 * 1024 * 1024) {
    reject(new Error('फाइल का आकार बहुत बड़ा है। कृपया 12 MB से छोटी तस्वीर चुनें।'));
    return;
  }

  const reader = new FileReader();
  reader.onerror = () => reject(new Error('तस्वीर पढ़ने में समस्या आई। कृपया पुनः प्रयास करें।'));

  reader.onload = () => {
    const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
    if (!rawDataUrl) {
      reject(new Error('तस्वीर लोड नहीं हो सकी।'));
      return;
    }

    const img = new Image();
    img.onerror = () => reject(new Error('तस्वीर का प्रारूप अमान्य है। कृपया स्पष्ट JPG/PNG फोटो चुनें।'));
    img.onload = () => {
      try {
        const imageDataUrl = renderScaledDataUrl(img, 1024, 0.84);
        const thumbnailDataUrl = renderScaledDataUrl(img, 280, 0.72);
        resolve({
          imageDataUrl,
          thumbnailDataUrl,
          width: img.width,
          height: img.height,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.src = rawDataUrl;
  };

  reader.readAsDataURL(file);
});
