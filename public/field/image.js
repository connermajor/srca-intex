// =====================================================================================================
// public/field/image.js: shrink a photo on the phone BEFORE it is saved or sent.
//
// Data is expensive in the Solomon Islands, and the brief says images must be "compressed and resized
// automatically on upload." A phone camera photo is 2 to 6 MB; we send about 150 KB.
//
// How: draw the photo onto a canvas no larger than MAX_EDGE pixels on its longest side, then export it as a
// JPEG. If the result is still bigger than MAX_BYTES we lower the quality (and finally the size) and try again.
// Side effect that matters for privacy: re-drawing a photo drops its EXIF data (including hidden GPS location).
// =====================================================================================================
export const MAX_EDGE = 1280;        // pixels on the longest side
export const MAX_BYTES = 200 * 1024; // target ceiling for one photo

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/**
 * @param {Blob} file  an image chosen from the camera or gallery
 * @returns {Promise<Blob>} a JPEG, at most MAX_BYTES unless the picture is too complex to shrink further
 */
export async function compressImage(file, { maxEdge = MAX_EDGE, maxBytes = MAX_BYTES } = {}) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That file could not be read as a picture.');
  }
  try {
    let edge = maxEdge;
    // Up to 4 sizes (each 80% of the last), and at each size up to 4 qualities.
    for (let size = 0; size < 4; size += 1) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.72, 0.6, 0.5, 0.4]) {
        const blob = await toBlob(canvas, quality);
        if (blob && blob.size <= maxBytes) return blob;
        if (blob && size === 3 && quality === 0.4) return blob;   // last attempt: send what we have
      }
      edge = Math.round(edge * 0.8);
    }
  } finally {
    bitmap.close();
  }
  throw new Error('That picture could not be shrunk.');
}
