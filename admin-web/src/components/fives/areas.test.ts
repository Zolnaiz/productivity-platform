/** Unit test for areas.ts: what an area's card says, in which order the cards stand, and which area is meant. */
import { describe, expect, it } from 'vitest';
import type { AreaStanding } from '../../services/fiveSAreas.service';
import type { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { areaCards, areaInLink, areasNamed, areasOf, cardsFor, nextStepOf } from './areas';
import { zoneUrl } from './zoneLink';

const TODAY = '2026-12-23';
const zone = (code: string, over: Partial<FiveSZone> = {}) =>
  ({ id: `z-${code}`, code, name: `Area ${code}`, auditFrequency: 'weekly', lastAuditAt: '2026-12-20', redTags: [], ...over }) as FiveSZone;
const plan = (id: string, zones: FiveSZone[]) => ({ id, name: id, site: id, zones }) as FiveSLayoutPlan;
const stood = (code: string, scores: number[], fixId?: string): AreaStanding => ({
  zoneId: `z-${code}`,
  checks: scores.map((score, index) => ({ score, on: `2026-12-${String(20 - (scores.length - 1 - index)).padStart(2, '0')}T02:00:00.000Z` })),
  fixId,
});
const cardOf = (area: FiveSZone, standing?: AreaStanding) => areaCards([plan('p', [area])], standing ? [standing] : [], TODAY)[0];

describe('what a card says', () => {
  it('says how the area stands against the standard and against the check before', () => {
    const card = cardOf(zone('A05', { lastAuditScore: 66 }), stood('A05', [82, 66], 'fix-1'));
    expect(card).toMatchObject({ score: 66, change: -16, below: true, due: '2026-12-27', isDue: false, fixId: 'fix-1' });
  });

  it('shows no change for a first check, nor for one that came out the same', () => {
    expect(cardOf(zone('A01', { lastAuditScore: 90 }), stood('A01', [90])).change).toBeUndefined();
    expect(cardOf(zone('A01', { lastAuditScore: 90 }), stood('A01', [90, 90])).change).toBeUndefined();
  });

  it("puts a score older than the checks at the line's end, so the number and the line agree", () => {
    const card = cardOf(zone('A01', { lastAuditScore: 78, lastAuditAt: '2026-12-21' }), stood('A01', [90]));
    expect(card.checks.map(({ score }) => score)).toEqual([90, 78]);
    expect(card).toMatchObject({ score: 78, change: -12 });
  });

  it('gives an area never checked no score, and its first check today', () => {
    const card = cardOf(zone('A09', { lastAuditAt: undefined }));
    expect(card).toMatchObject({ checks: [], below: false, due: '', isDue: true });
    expect(card.score).toBeUndefined();
  });
});

describe('the order and the pills', () => {
  const cards = areaCards(
    [
      plan('p', [
        zone('A01', { lastAuditScore: 100 }),
        zone('A02', { lastAuditScore: 70 }),
        zone('A03', { lastAuditAt: undefined }),
        zone('A10', { lastAuditScore: 86, redTags: [{ id: 't', title: 'Box', disposition: '', status: 'open' }] }),
      ]),
      plan('q', [zone('B01', { lastAuditScore: 66, lastAuditAt: '2026-12-10' }), zone('A9', { lastAuditScore: 86 })]),
    ],
    [],
    TODAY,
  );

  it('stands the worst first, the never checked after those below the standard, over every plan', () => {
    expect(cards.map(({ zone: { code } }) => code)).toEqual(['B01', 'A02', 'A03', 'A9', 'A10', 'A01']);
  });

  it('narrows to what is below the standard, due or late, or red-tagged', () => {
    const codes = (filter: Parameters<typeof cardsFor>[1]) => cardsFor(cards, filter).map(({ zone: { code } }) => code);
    expect(codes('below')).toEqual(['B01', 'A02']);
    expect(codes('due')).toEqual(['B01', 'A03']);
    expect(codes('tagged')).toEqual(['A10']);
    expect(codes(null)).toHaveLength(6);
  });
});

describe('the one thing to do about an area', () => {
  const low = zone('A05', { lastAuditScore: 66 });
  const due = zone('A05', { lastAuditScore: 66, lastAuditAt: '2026-12-16' });

  it('is the check on its day, and the open fix until then', () => {
    expect(nextStepOf(cardOf(due, stood('A05', [66], 'fix')), true)).toBe('check');
    expect(nextStepOf(cardOf(low, stood('A05', [66], 'fix')), true)).toBe('fix');
    expect(nextStepOf(cardOf(low, stood('A05', [66])), true)).toBe('check');
  });

  it('is never a check for somebody who may not record one', () => {
    expect(nextStepOf(cardOf(due, stood('A05', [66], 'fix')), false)).toBe('fix');
    expect(nextStepOf(cardOf(due), false)).toBe('open');
  });
});

describe('which area is meant', () => {
  const areas = areasOf([plan('p', [zone('A05', { name: 'Tool room' }), zone('A06', { name: 'Tea room' })]), plan('q', [zone('A05', { id: 'other', name: 'Yard' })])]);

  it('follows a label of these areas, and no other address', () => {
    expect(areaInLink(zoneUrl('https://app.example', 'p', 'z-A05'), areas)?.zone.name).toBe('Tool room');
    expect(areaInLink('https://app.example/zone/p/gone', areas)).toBeUndefined();
    expect(areaInLink('https://elsewhere.example/menu', areas)).toBeUndefined();
  });

  it('finds an area by its code on either keyboard, and by a part of its name', () => {
    const names = (text: string) => areasNamed(text, areas).map((area) => area.zone.name);
    expect(names('a05')).toEqual(['Tool room', 'Yard']);
    // The same code typed with the Cyrillic letter that looks like an A.
    expect(names('\u041005')).toEqual(['Tool room', 'Yard']);
    expect(names('room')).toEqual(['Tool room', 'Tea room']);
    expect(names(' ')).toEqual([]);
  });
});
