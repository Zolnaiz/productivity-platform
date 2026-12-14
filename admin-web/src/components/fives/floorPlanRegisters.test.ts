/** Unit test for floorPlanRegisters.ts: what each 5S register file holds, and in whose words. */
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { FiveSLayoutPlan, FiveSRedTag, FiveSZone } from '../../types/fiveS.types';
import { localDay } from '../../utils/localDay';
import { auditWalkCsvRows, dayOf, redTagRegisterCsvRows, zoneLabelCsvRows, zoneLabelSheet } from './floorPlanRegisters';

// Keys stand in for the words, so the rows can be read without a language.
const t = ((key: string) => key) as unknown as TFunction;

const zone = (over: Partial<FiveSZone> = {}) =>
  ({
    id: 'z1',
    code: 'A01',
    name: 'Packing',
    stage: 'set_in_order',
    auditFrequency: 'weekly',
    redTags: [],
    ...over,
  }) as FiveSZone;

describe('dayOf', () => {
  it('keeps a plain day and turns a moment into the reader’s calendar day', () => {
    const moment = '2026-12-11T23:30:00.000Z';

    expect(dayOf('2026-12-11')).toBe('2026-12-11');
    expect(dayOf(moment)).toBe(localDay(new Date(moment)));
    expect(dayOf(undefined)).toBe('');
  });
});

describe('zoneLabelCsvRows', () => {
  const plan = { zones: [zone({ ownerName: 'Saran' })] } as FiveSLayoutPlan;
  const labels = [{ id: 'z1', code: 'A01', zone: 'Packing', lastAuditScore: '80%', lastAuditAt: '', redTags: 2, lastCleaned: '' }];

  it('names the stage and its audit cycle, not their keys', () => {
    const [headers, row] = zoneLabelCsvRows(plan, labels, true, t);

    expect(headers[0]).toBe('fiveS.csv.code');
    expect(row).toContain('fiveS.stage.setInOrder');
    expect(row).toContain('auditTiers.frequency.weekly');
    expect(row).toContain('Saran');
  });

  it('leaves the audit columns out where audits are not shown', () => {
    const [headers, row] = zoneLabelCsvRows(plan, labels, false, t);

    expect(headers).not.toContain('fiveS.csv.frequency');
    expect(row).toHaveLength(headers.length);
  });
});

describe('redTagRegisterCsvRows', () => {
  it('falls back to the area’s owner, or says nobody, when the tag has none', () => {
    const tag = { id: 'r1', title: 'Broken pallet', status: 'open', disposition: 'scrap' } as unknown as FiveSRedTag;
    const [, owned, unowned] = redTagRegisterCsvRows(
      [
        { zone: zone({ ownerName: 'Bat' }), redTag: tag },
        { zone: zone(), redTag: tag },
      ],
      t,
    );

    expect(owned[2]).toBe('Bat');
    expect(unowned[2]).toBe('fiveS.ui.unassigned');
  });
});

describe('auditWalkCsvRows', () => {
  it('numbers the walk in order and gives the score as a percentage', () => {
    const timing = { status: 'overdue' as const, dueDate: '2026-12-10', daysUntil: -2 };
    const [, first, second] = auditWalkCsvRows(
      [
        { zone: zone({ lastAuditScore: 72 }), timing },
        { zone: zone({ code: 'B02' }), timing },
      ],
      t,
    );

    expect(first[0]).toBe(1);
    expect(first[8]).toBe('72%');
    expect(second[0]).toBe(2);
    expect(second[8]).toBe('');
  });
});

describe('zoneLabelSheet', () => {
  const plan = {
    id: 'plan-1',
    name: 'Ground floor',
    zones: [zone({ contents: 'Boxes', standard: 'Clear aisle', labelText: 'A01', objects: [] } as Partial<FiveSZone>)],
    objects: [],
  } as unknown as FiveSLayoutPlan;

  it('points each label at its area on the address it was printed from, in the reader’s words', () => {
    const html = zoneLabelSheet(plan, 'https://plant.example', true, t);

    expect(html).toContain('Ground floor');
    expect(html).toContain('fiveS.stage.setInOrder');
    // Nobody's area, said as the page says it, rather than left blank.
    expect(html).toContain('fiveS.ui.unassigned');
    expect(html).toContain('<path');
  });
});
