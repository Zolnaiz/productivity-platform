/**
 * Reading a blueprint image for the 5S floor plan.
 *
 * The plan carries its blueprint inline, as a data URL, and the editor
 * (FiveSFloorPlanSetup) saves the plan whole on every change. A photo straight
 * from a phone is several megabytes - a third more again as base64 - so a large
 * one is drawn down to BLUEPRINT_MAX_SIDE on its longer side before it goes into
 * the plan. The server takes up to 10 MB (backend app-config REQUEST_BODY_LIMIT).
 */

/** Longest side a blueprint keeps, in pixels: enough to read a floor plan on a large screen. */
export const BLUEPRINT_MAX_SIDE = 2400;

/** Files up to this size are kept as they are. */
const KEEP_AS_IS_BYTES = 1_000_000;

const readAsDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const loadImage = (source: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The image could not be read.'));
    image.src = source;
  });

/** The size to draw an image at so its longer side is at most `maxSide`; never larger than it is. */
export const fittedSize = (width: number, height: number, maxSide = BLUEPRINT_MAX_SIDE) => {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

/**
 * The blueprint as a data URL: as it is when small, otherwise redrawn smaller as
 * a JPEG on white. Where the browser cannot redraw it (no canvas), or the result
 * is no smaller, the original is kept. Rejects when the file cannot be read.
 */
export const readBlueprint = async (file: File): Promise<string> => {
  const original = await readAsDataUrl(file);
  if (file.size <= KEEP_AS_IS_BYTES) return original;

  try {
    const image = await loadImage(original);
    const size = fittedSize(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) return original;
    // JPEG has no transparency: a transparent drawing would otherwise turn black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    const smaller = canvas.toDataURL('image/jpeg', 0.85);
    return smaller.startsWith('data:image/') && smaller.length < original.length ? smaller : original;
  } catch {
    return original;
  }
};
