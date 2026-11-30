const MAX_DIMENSION_PX = 1600;
const JPEG_QUALITY = 0.82;

export interface CompressedImage {
  fileName: string;
  contentType: 'image/jpeg';
  sizeBytes: number;
  blob: Blob;
  previewUrl: string;
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read selected image'));
    img.src = objectUrl;
  });
}

function looksLikeHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/**
 * Phones (iPhone) save HEIC photos. Safari can decode them, but Chrome / Edge / Firefox on a
 * PC cannot, so convert to JPEG in the browser first. The converter is loaded on demand only
 * when needed, so it adds nothing to the normal page load.
 */
async function heicToJpegBlob(file: File): Promise<Blob> {
  const { default: heic2any } = await import('heic2any');
  const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
  return Array.isArray(out) ? out[0] : out;
}

/**
 * Resize an image file so its longest side is at most 1600px and encode as JPEG.
 */
export async function compressImageFile(file: File): Promise<CompressedImage> {
  let source: Blob = file;
  let objectUrl = URL.createObjectURL(source);
  try {
    let img: HTMLImageElement;
    try {
      img = await loadImageElement(objectUrl);
    } catch (firstErr) {
      if (!looksLikeHeic(file)) throw firstErr;
      // Browser can't decode HEIC natively: convert, then retry once.
      URL.revokeObjectURL(objectUrl);
      source = await heicToJpegBlob(file);
      objectUrl = URL.createObjectURL(source);
      img = await loadImageElement(objectUrl);
    }
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longest > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longest : 1;

    const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Failed to compress image'));
        },
        'image/jpeg',
        JPEG_QUALITY,
      );
    });

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'document';
    const previewUrl = URL.createObjectURL(blob);

    return {
      fileName: `${baseName}.jpg`,
      contentType: 'image/jpeg',
      sizeBytes: blob.size,
      blob,
      previewUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
