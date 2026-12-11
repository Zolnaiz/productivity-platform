/** Unit test for floorPlanExport.ts: file names, saving a file, paper colours for an export, and the label sheet. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileStem, repaintForPaper, saveFile, zoneLabelSheetHtml, ZoneLabel } from './floorPlanExport';
import { canvasColours } from './floorPlanTheme';

const words = {
  owner: 'Owner:',
  stage: 'Stage:',
  cycle: 'Cycle:',
  lastScore: 'Last score:',
  lastAudit: 'Last audit:',
  redTags: 'Red tags:',
  cleaned: 'Cleaned:',
  contents: 'Contents:',
  standard: 'Standard:',
  label: 'Label:',
};

const label = (over: Partial<ZoneLabel> = {}): ZoneLabel => ({
  id: 'z1',
  code: 'A01',
  zone: 'Storage',
  owner: 'Saran',
  stage: 'Set in order',
  auditCycle: 'weekly',
  lastAuditScore: '88%',
  lastAuditAt: '2026-12-01',
  redTags: 2,
  lastCleaned: '',
  contents: 'Bins',
  standard: 'Floor clear',
  labelNote: '',
  ...over,
});

afterEach(() => vi.restoreAllMocks());

describe('fileStem', () => {
  it('makes a plan name safe for a file name', () => {
    expect(fileStem('Line 2 / Main Plant')).toBe('line-2-main-plant');
  });
});

describe('saveFile', () => {
  it('downloads the contents under the name given and lets go of the copy', () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:plan');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    saveFile('a,b', 'text/csv', 'plan.csv');

    expect((create.mock.calls[0][0] as Blob).type).toBe('text/csv');
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('plan.csv');
    expect(link.href).toBe('blob:plan');
    expect(revoke).toHaveBeenCalledWith('blob:plan');
  });
});

describe('repaintForPaper', () => {
  it('swaps the dark canvas colours for paper’s and leaves an area’s own colour alone', () => {
    const night = canvasColours(true);
    const day = canvasColours(false);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.innerHTML = `
      <rect data-canvas-background="" fill="${night.paper}"/>
      <line stroke="${night.grid}"/>
      <path stroke="${night.ink}" fill="${night.ink}"/>
      <rect id="zone" fill="#16a34a24" stroke="#16a34a"/>`;

    repaintForPaper(svg, night, day);

    expect(svg.querySelector('[data-canvas-background]')?.getAttribute('fill')).toBe(day.paper);
    expect(svg.querySelector('line')?.getAttribute('stroke')).toBe(day.grid);
    expect(svg.querySelector('path')?.getAttribute('stroke')).toBe(day.ink);
    expect(svg.querySelector('path')?.getAttribute('fill')).toBe(day.ink);
    expect(svg.querySelector('#zone')?.getAttribute('stroke')).toBe('#16a34a');
  });
});

describe('zoneLabelSheetHtml', () => {
  const sheet = (over: Partial<Parameters<typeof zoneLabelSheetHtml>[0]> = {}) => {
    const html = zoneLabelSheetHtml({ title: 'Main plant', labels: [label()], codes: new Map(), showAuditControls: false, words, ...over });
    return new DOMParser().parseFromString(html, 'text/html');
  };

  it('prints one label per zone, with its words, and a dash for anything left blank', () => {
    const page = sheet();

    expect(page.querySelectorAll('.label')).toHaveLength(1);
    expect(page.querySelector('.code')?.textContent).toBe('A01');
    const lines = [...page.querySelectorAll('.meta, .standard')].map((element) => element.textContent);
    expect(lines).toContain('Stage: Set in order');
    expect(lines).toContain('Red tags: 2 / Cleaned: -');
    expect(lines).toContain('Label: -');
  });

  it('prints the audit lines only for somebody who runs audits', () => {
    expect(sheet().body.textContent).not.toContain('Last score');

    const page = sheet({ showAuditControls: true });

    expect(page.body.textContent).toContain('Stage: Set in order / Cycle: weekly');
    expect(page.body.textContent).toContain('Last score: 88%');
  });

  it('draws the zone’s QR code where it has one', () => {
    const page = sheet({ codes: new Map([['z1', { size: 21, path: 'M0 0h7v7H0z' }]]) });

    expect(page.querySelector('svg.qr')?.getAttribute('viewBox')).toBe('0 0 21 21');
    expect(page.querySelector('svg.qr path')?.getAttribute('d')).toBe('M0 0h7v7H0z');
  });

  it('prints what somebody typed as text, never as markup', () => {
    const page = sheet({ title: '<b>Plant</b>', labels: [label({ zone: '<img src=x onerror=alert(1)>' })] });

    expect(page.querySelector('img')).toBeNull();
    expect(page.querySelector('.zone')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(page.querySelector('h1')?.textContent).toBe('<b>Plant</b>');
  });
});
