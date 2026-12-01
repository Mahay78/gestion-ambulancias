/**
 * Utilidad centralizada para comprimir imágenes y documentos escaneados antes de guardarlos
 * en LocalStorage, evitando superar el límite de ~5MB del navegador.
 */
export const compressImageFile = (
  file: File,
  maxDim = 640,
  quality = 0.62,
  maxPdfBytes = 250 * 1024
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const resultStr = ev.target?.result as string;
      if (!file.type.startsWith('image/')) {
        if (file.size <= maxPdfBytes) {
          resolve(resultStr);
        } else {
          const maxMb = (maxPdfBytes / (1024 * 1024)).toFixed(1);
          reject(
            new Error(
              `El archivo supera ${maxPdfBytes >= 1024 * 1024 ? `${maxMb} MB` : `${Math.round(maxPdfBytes / 1024)} KB`}.`
            )
          );
        }
        return;
      }

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } else {
          resolve(resultStr);
        }
      };
      img.onerror = reject;
      img.src = resultStr;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};
