/** Unit test for layout-merge.ts: saving a plan the floor has written to meanwhile. */
import { mergeFloorFacts, mergeZoneChanges } from './layout-merge';

const opened = new Date('2026-09-28T02:00:00.000Z');

const zone = (over: Record<string, unknown> = {}) => ({ id: 'z1', code: 'A01', name: 'Reception', ...over });

/**
 * The editor saves the whole plan; the floor writes parts of it through routes
 * of its own. A plan saved as it stood when the editor opened it must not
 * write the floor's work back to what it was.
 */
describe('saving a plan the floor has written to meanwhile', () => {
  it('keeps a red tag raised from a phone after the editor read the plan', () => {
    const stored = [
      zone({
        redTags: [
          { id: 't-old', title: 'Box', status: 'open', createdAt: '2026-09-27T00:00:00.000Z' },
          { id: 't-phone', title: 'Spare chair', status: 'open', createdAt: '2026-09-28T02:05:00.000Z' },
        ],
      }),
    ];
    const sent = [zone({ name: 'Front desk', redTags: [{ id: 't-old', title: 'Box', status: 'open' }] })];

    const [merged] = mergeFloorFacts(stored, sent, opened);

    expect(merged.name).toBe('Front desk');
    expect(merged.redTags.map((tag: { id: string }) => tag.id)).toEqual(['t-old', 't-phone']);
    expect(merged.redTagCount).toBe(2);
  });

  it('lets the editor remove a tag it had seen', () => {
    const stored = [zone({ redTags: [{ id: 't-old', status: 'open', createdAt: '2026-09-27T00:00:00.000Z' }] })];

    const [merged] = mergeFloorFacts(stored, [zone({ redTags: [] })], opened);

    expect(merged.redTags).toEqual([]);
    expect(merged.redTagCount).toBe(0);
  });

  it('keeps a tag closed when its cleanup task was finished', () => {
    const stored = [zone({ redTags: [{ id: 't1', status: 'open', closedAt: '2026-09-28T03:00:00.000Z' }] })];

    const [merged] = mergeFloorFacts(stored, [zone({ redTags: [{ id: 't1', status: 'open', title: 'Renamed' }] })], opened);

    expect(merged.redTags[0]).toMatchObject({ title: 'Renamed', closedAt: '2026-09-28T03:00:00.000Z' });
    expect(merged.redTagCount).toBe(0);
  });

  it('keeps the later cleaning and the later audit, score with its date', () => {
    const stored = [
      zone({
        lastCleanedAt: '2026-09-28',
        lastAuditAt: '2026-09-28T01:00:00.000Z',
        lastAuditScore: 80,
        tierAudits: { '1': { lastAuditAt: '2026-09-28T01:00:00.000Z', lastAuditScore: 80 } },
      }),
    ];
    const sent = [
      zone({
        lastCleanedAt: '2026-09-20',
        lastAuditAt: '2026-09-21T01:00:00.000Z',
        lastAuditScore: 60,
        tierAudits: { '1': { lastAuditAt: '2026-09-21T01:00:00.000Z', lastAuditScore: 60 } },
      }),
    ];

    const [merged] = mergeFloorFacts(stored, sent, opened);

    expect(merged).toMatchObject({ lastCleanedAt: '2026-09-28', lastAuditAt: '2026-09-28T01:00:00.000Z', lastAuditScore: 80 });
    expect(merged.tierAudits['1'].lastAuditScore).toBe(80);
  });

  it('drops a zone the editor deleted, and takes a new one as it is', () => {
    const merged = mergeFloorFacts([zone()], [zone({ id: 'z2', name: 'New' })], opened);

    expect(merged.map((item) => item.id)).toEqual(['z2']);
  });

  it('without knowing when the editor read the plan, keeps only what the editor sent', () => {
    const stored = [zone({ redTags: [{ id: 't-phone', status: 'open', createdAt: '2026-09-28T02:05:00.000Z' }] })];

    const [merged] = mergeFloorFacts(stored, [zone({ redTags: [] })]);

    expect(merged.redTags).toEqual([]);
  });
});

/**
 * Two people fill in the area table at once: each opened it, each changed their own rows, each saved the whole table.
 * The second save used to write the first person's rows back to what they had been. A client that says what it changed
 * has only that written.
 */
describe('saving only what this person changed', () => {
  const nothing = { zones: [], removedZones: [], redTags: [], removedRedTags: [], parts: [] };
  const a = (over: Record<string, unknown> = {}) => ({ id: 'a', code: 'A01', name: 'Reception', ownerId: 'u1', ...over });
  const b = (over: Record<string, unknown> = {}) => ({ id: 'b', code: 'A02', name: 'Storage', ownerId: 'u2', ...over });

  it('leaves an area somebody else changed as they left it', () => {
    const merged = mergeZoneChanges([a({ ownerId: 'u9' }), b()], [a(), b({ name: 'Main storage' })], {
      ...nothing,
      zones: [{ id: 'b', fields: ['name'] }],
    });

    expect(merged).toEqual([a({ ownerId: 'u9' }), b({ name: 'Main storage' })]);
  });

  it('puts two people’s changes to one area together', () => {
    const [merged] = mergeZoneChanges([a({ ownerId: 'u9' })], [a({ standard: 'Clear floor' })], {
      ...nothing,
      zones: [{ id: 'a', fields: ['standard'] }],
    });

    expect(merged).toEqual(a({ ownerId: 'u9', standard: 'Clear floor' }));
  });

  it('keeps the count of an area whose tags were only ever counted', () => {
    const [merged] = mergeZoneChanges([a({ redTagCount: 3, redTags: [] })], [a({ name: 'Front desk' })], {
      ...nothing,
      zones: [{ id: 'a', fields: ['name'] }],
    });

    expect(merged).toMatchObject({ name: 'Front desk', redTagCount: 3 });
  });

  it('keeps the other tags made from a count when one of them is closed', () => {
    const tag = (n: number, over = {}) => ({ id: `legacy-redtag-a-${n}`, status: 'open', ...over });
    const closed = tag(1, { status: 'closed', closedAt: '2026-12-25T00:00:00.000Z' });
    const [merged] = mergeZoneChanges([a({ redTagCount: 3 })], [a({ redTags: [closed, tag(2), tag(3)] })], {
      ...nothing,
      zones: [{ id: 'a', fields: ['redTags'] }],
      redTags: [closed.id],
    });

    expect(merged.redTags).toHaveLength(3);
    expect(merged.redTagCount).toBe(2);
  });

  it('clears a field this person emptied', () => {
    const [merged] = mergeZoneChanges([a()], [{ id: 'a', code: 'A01', name: 'Reception' }], {
      ...nothing,
      zones: [{ id: 'a', fields: ['ownerId'] }],
    });

    expect(merged.ownerId).toBeUndefined();
  });

  it('keeps an area somebody else added, and does not bring back one they removed', () => {
    const merged = mergeZoneChanges([b(), a({ id: 'c', code: 'A03' })], [a(), b({ name: 'Main storage' })], {
      ...nothing,
      zones: [{ id: 'b', fields: ['name'] }],
    });

    expect(merged.map((zone) => zone.id)).toEqual(['b', 'c']);
  });

  it('adds the area this person added and drops the one they removed', () => {
    const merged = mergeZoneChanges([a({ ownerId: 'u9' }), b()], [b(), a({ id: 'c', code: 'A03' })], {
      ...nothing,
      zones: [{ id: 'c', fields: ['code', 'name', 'ownerId'] }],
      removedZones: ['a'],
    });

    expect(merged.map((zone) => zone.id)).toEqual(['b', 'c']);
  });

  it('keeps what this person typed into an area that was removed meanwhile', () => {
    const merged = mergeZoneChanges([b()], [a({ standard: 'Clear floor' }), b()], {
      ...nothing,
      zones: [{ id: 'a', fields: ['standard'] }],
    });

    expect(merged.map((zone) => zone.id)).toEqual(['a', 'b']);
  });

  it('keeps the tags others raised or changed, and drops only the one this person removed', () => {
    const tag = (id: string, over: Record<string, unknown> = {}) => ({ id, title: id, status: 'open', ...over });
    const stored = [a({ redTags: [tag('t1', { dueDate: '2026-12-30' }), tag('t2'), tag('t3'), tag('t-phone')] })];
    const sent = [a({ redTags: [tag('t1'), tag('t3', { title: 'Broken chair' }), tag('t-new')] })];

    const [merged] = mergeZoneChanges(stored, sent, {
      ...nothing,
      zones: [{ id: 'a', fields: ['redTags'] }],
      redTags: ['t3', 't-new'],
      removedRedTags: ['t2'],
    });

    expect(merged.redTags).toEqual([
      tag('t1', { dueDate: '2026-12-30' }),
      tag('t3', { title: 'Broken chair' }),
      tag('t-new'),
      tag('t-phone'),
    ]);
    expect(merged.redTagCount).toBe(4);
  });

  it('ignores a field name no area has', () => {
    const [merged] = mergeZoneChanges([a()], [a()], {
      ...nothing,
      zones: [{ id: 'a', fields: ['__proto__', 'constructor', 'nonsense', 'id'] }],
    });

    expect(merged).toEqual(a());
    expect(Object.keys(merged)).not.toEqual(expect.arrayContaining(['nonsense']));
  });
});
