/**
 * The link on a zone's label, and the square that carries it.
 *
 * A 5S label on a wall says what belongs in the area and who owns it. What it
 * cannot say is what the standard is in full, what is still red-tagged, or
 * when the area was last audited — and somebody standing in front of it with a
 * phone is exactly the person who wants to know.
 *
 * So the label carries a code that opens that zone. The link has to survive
 * being printed and stuck to a wall for a year, which is why it names the plan
 * and the zone rather than carrying a token: nothing to expire, nothing to
 * leak, and a label that still works after the plan is edited.
 */

import qrcode from 'qrcode-generator';

/**
 * Where a zone's label points.
 *
 * A path rather than a full URL when no origin is given, so the same function
 * serves a link inside the application and a code printed from it.
 */
export const zonePath = (planId: string, zoneId: string) =>
  `/zone/${encodeURIComponent(planId)}/${encodeURIComponent(zoneId)}`;

/** The same page with its checklist already open (ZonePage), for a button that says "Check". */
export const checkPath = (planId: string, zoneId: string) => `${zonePath(planId, zoneId)}?check=1`;

export const zoneUrl = (origin: string, planId: string, zoneId: string) =>
  `${origin.replace(/\/+$/, '')}${zonePath(planId, zoneId)}`;

export interface QrCode {
  /** How many modules across the code is; it is always square. */
  size: number;
  /** One SVG path covering every dark module, so a code is one element. */
  path: string;
}

/**
 * A QR code as an SVG path, in module units.
 *
 * Drawn as paths rather than as an image because a label is printed: a path
 * stays crisp at whatever size the sheet puts it, and a raster at 96 dpi does
 * not. One path for the whole code rather than a rectangle per module keeps a
 * sheet of forty labels to forty elements instead of forty thousand.
 *
 * Error correction M — about 15% — because a label on a workshop wall collects
 * dust and forklift scuffs, and a code that stops scanning the first time
 * somebody brushes it is not worth printing.
 */
export const qrPath = (text: string): QrCode => {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();

  const size = code.getModuleCount();
  const parts: string[] = [];

  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (code.isDark(row, column)) parts.push(`M${column} ${row}h1v1h-1z`);
    }
  }

  return { size, path: parts.join('') };
};

/**
 * The file name of a zone's downloaded code: `5S_A01.png`. The area code is
 * what is written on the wall, so it is what someone searches their folder for.
 */
export const qrPngFileName = (code: string) => `5S_${code.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'zone'}.png`;

/** Pixels per QR module: about 6 cm across at 300 dpi, big enough to scan from a step away. */
const PNG_MODULE = 20;
/** The blank margin a scanner needs around a code, in modules (the QR standard asks for four). */
const QUIET = 4;

/**
 * One zone's code as a print-ready PNG, with its code and name under it, for
 * a single label stuck at the area (the label sheet prints many at once).
 * Drawn from the same path as the on-screen square, so both scan alike.
 */
export const qrPng = (text: string, caption: string[]): Promise<Blob> => {
  const code = qrPath(text);
  const side = (code.size + QUIET * 2) * PNG_MODULE;
  const lineHeight = 44;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side + caption.length * lineHeight + PNG_MODULE;
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('Canvas is not available'));

  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  context.save();
  context.scale(PNG_MODULE, PNG_MODULE);
  context.translate(QUIET, QUIET);
  context.fill(new Path2D(code.path));
  context.restore();

  context.textAlign = 'center';
  caption.forEach((line, index) => {
    // The first line is the area code, larger; the name under it may be long, so it is fitted to the width.
    context.font = `${index === 0 ? 'bold 36px' : '28px'} system-ui, sans-serif`;
    context.fillText(line, side / 2, side + index * lineHeight, side - PNG_MODULE * 2);
  });

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png'),
  );
};
