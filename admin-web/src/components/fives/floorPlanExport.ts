/**
 * What leaves the 5S floor-plan editor (STATUS P2-14, split out of FiveSFloorPlanSetup): saving a file from the
 * browser under the plan's name, turning a plan drawn in the dark theme back into paper colours before it is
 * exported, and the printable sheet of zone labels with a QR code per zone.
 *
 * Pure apart from saveFile, which needs the DOM: the editor gathers the plan, the words and the codes, and calls
 * these. floorPlanExport.test.ts covers them.
 */
import { CanvasColours } from './floorPlanTheme';
import { escapeHtml } from './floorPlanFormats';
import { QrCode } from './zoneLink';

/** The plan's name as the start of a file name: lower case, anything but letters and digits made a dash. */
export const fileStem = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** Saves a file in the browser under the name given, as a click on a download link would. */
export const saveFile = (contents: BlobPart, type: string, fileName: string) => {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

/**
 * Repaints an exported copy of the canvas from the screen's colours to paper's, in place.
 *
 * A plan leaving the editor is going onto white paper, whatever theme it was drawn in: the night colours would
 * print as a black rectangle. Only the canvas's own colours (paper, ink, grid, measure lines) are swapped; the
 * areas keep the colours their owners chose.
 */
export const repaintForPaper = (svg: SVGSVGElement, screen: CanvasColours, paper: CanvasColours) => {
  svg.querySelectorAll('[data-canvas-background]').forEach((element) => {
    if (element.getAttribute('fill') === screen.paper) element.setAttribute('fill', paper.paper);
  });
  svg.querySelectorAll('[stroke], [fill]').forEach((element) => {
    if (element.getAttribute('stroke') === screen.ink) element.setAttribute('stroke', paper.ink);
    if (element.getAttribute('fill') === screen.ink) element.setAttribute('fill', paper.ink);
    if (element.getAttribute('stroke') === screen.grid) element.setAttribute('stroke', paper.grid);
    if (element.getAttribute('stroke') === screen.measure) element.setAttribute('stroke', paper.measure);
    if (element.getAttribute('stroke') === screen.paper) element.setAttribute('stroke', paper.paper);
  });
};

/** One zone's label, already in the reader's words (fiveSLayout.service buildZoneLabelRows, translated). */
export interface ZoneLabel {
  id: string;
  code: string;
  zone: string;
  owner: string;
  stage: string;
  auditCycle: string;
  lastAuditScore: string;
  lastAuditAt: string;
  redTags: string | number;
  lastCleaned: string;
  contents?: string;
  standard?: string;
  labelNote?: string;
}

export interface ZoneLabelSheet {
  title: string;
  labels: ZoneLabel[];
  /** The QR code of each zone's page, by zone id; a zone without one is printed without a code. */
  codes: Map<string, QrCode>;
  /** Audit cycle, last score and last audit are printed for people who run audits only. */
  showAuditControls: boolean;
  /** The captions, in the reader's language. */
  words: Record<'owner' | 'stage' | 'cycle' | 'lastScore' | 'lastAudit' | 'redTags' | 'cleaned' | 'contents' | 'standard' | 'label', string>;
}

/** The QR code as inline SVG, drawn in module units so it stays sharp at any print size. */
const qrSvg = (code: QrCode, name: string) =>
  `<svg class="qr" viewBox="0 0 ${code.size} ${code.size}" shape-rendering="crispEdges" role="img" aria-label="${escapeHtml(name)}">` +
  `<rect width="${code.size}" height="${code.size}" fill="#ffffff"/><path d="${code.path}" fill="#111827"/></svg>`;

/** A caption and its value as one line of a label; an empty value prints as a dash, so a blank is visibly blank. */
const line = (caption: string, value: string | number | undefined) =>
  `<strong>${escapeHtml(caption)}</strong> ${escapeHtml(value === '' || value === undefined ? '-' : value)}`;

/**
 * The printable sheet: two labels to a row, each with its code, name, owner, stage and red tags, what belongs
 * there and the standard. Every value somebody typed is escaped, so a zone name cannot inject markup.
 */
export const zoneLabelSheetHtml = ({ title, labels, codes, showAuditControls, words }: ZoneLabelSheet) => `<html>
  <head>
    <title>${escapeHtml(title)}</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 24px; color: #111827; }
      .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .label { border: 2px solid #111827; border-radius: 8px; padding: 14px; min-height: 180px; page-break-inside: avoid; }
      .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .qr { width: 96px; height: 96px; flex: none; }
      .code { font-size: 32px; font-weight: 800; }
      .zone { font-size: 18px; font-weight: 700; margin-top: 4px; }
      .meta { margin-top: 8px; font-size: 13px; line-height: 1.45; }
      .standard { margin-top: 10px; border-top: 1px solid #d1d5db; padding-top: 8px; font-size: 12px; }
      @media print { body { margin: 12mm; } }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(title)}</h1>
    <div class="grid">
${labels
  .map((label) => {
    const code = codes.get(label.id);
    const stage = line(words.stage, label.stage) + (showAuditControls ? ` / ${line(words.cycle, label.auditCycle)}` : '');
    return `      <div class="label">
        <div class="head">
          <div><div class="code">${escapeHtml(label.code)}</div><div class="zone">${escapeHtml(label.zone)}</div></div>
          ${code ? qrSvg(code, label.code) : ''}
        </div>
        <div class="meta">${line(words.owner, label.owner)}</div>
        <div class="meta">${stage}</div>
${
  showAuditControls
    ? `        <div class="meta">${line(words.lastScore, label.lastAuditScore)}</div>
        <div class="meta">${line(words.lastAudit, label.lastAuditAt)}</div>
`
    : ''
}        <div class="meta">${line(words.redTags, label.redTags)} / ${line(words.cleaned, label.lastCleaned)}</div>
        <div class="meta">${line(words.contents, label.contents)}</div>
        <div class="standard">${line(words.standard, label.standard)}</div>
        <div class="meta">${line(words.label, label.labelNote)}</div>
      </div>`;
  })
  .join('\n')}
    </div>
  </body>
</html>`;
