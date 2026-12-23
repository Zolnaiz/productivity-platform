/** Unit tests for planChanges.ts: what one save of a 5S plan changed, by id and field name. */
import { describe, expect, it } from 'vitest';
import type { FiveSLayoutPlan, FiveSZone } from '../types/fiveS.types';
import { planChanges } from './planChanges';

const zone = (id: string, over: Partial<FiveSZone> = {}): FiveSZone => ({
  id, code: id.toUpperCase(), name: id, color: '#38bdf8', x: 0, y: 0, width: 10, height: 10, contents: '', standard: '',
  labelText: '', stage: 'sort', auditFrequency: 'weekly', redTags: [], ...over,
});

const tag = (id: string, over = {}) => ({ id, title: id, disposition: '', status: 'open' as const, ...over });

const plan = (zones: FiveSZone[], over: Partial<FiveSLayoutPlan> = {}): FiveSLayoutPlan => ({
  id: 'plan-1', name: 'Ground', site: 'Plant', scale: '1', zones, objects: [], walls: [], updatedAt: '2026-12-23T00:00:00.000Z', ...over,
});

const nothing = { zones: [], removedZones: [], redTags: [], removedRedTags: [], parts: [] };

describe('what a plan save changed', () => {
  it('is nothing for a copy nobody touched, whenever it was stamped', () => {
    const before = plan([zone('a'), zone('b')]);

    expect(planChanges(before, { ...before, zones: before.zones.map((item) => ({ ...item })), updatedAt: '2027-01-01' })).toEqual(nothing);
  });

  it('names each field that differs, including one that was emptied', () => {
    const before = plan([zone('a', { ownerId: 'u1' }), zone('b')]);
    const after = plan([zone('a', { ownerId: undefined, name: 'Reception' }), zone('b')]);

    const { zones, ...rest } = planChanges(before, after);

    expect(rest).toEqual({ removedZones: [], redTags: [], removedRedTags: [], parts: [] });
    expect(zones).toHaveLength(1);
    expect(zones[0].id).toBe('a');
    expect([...zones[0].fields].sort()).toEqual(['name', 'ownerId']);
  });

  it('names an added area with every field it has, and a removed one', () => {
    const { zones, removedZones } = planChanges(plan([zone('a')]), plan([zone('c')]));

    expect(removedZones).toEqual(['a']);
    expect(zones[0].id).toBe('c');
    expect(zones[0].fields).toEqual(expect.arrayContaining(['code', 'name', 'x', 'stage']));
  });

  it('names red tags by their own ids: raised, edited and removed', () => {
    const before = plan([zone('a', { redTags: [tag('t1'), tag('t2'), tag('t3')] })]);
    const after = plan([zone('a', { redTags: [tag('t1'), tag('t3', { status: 'disposed' }), tag('t4')] })]);

    expect(planChanges(before, after)).toEqual({
      ...nothing,
      zones: [{ id: 'a', fields: ['redTags'] }],
      redTags: ['t3', 't4'],
      removedRedTags: ['t2'],
    });
  });

  it('names a tag moved to another area as raised there and removed here', () => {
    const before = plan([zone('a', { redTags: [tag('t1')] }), zone('b')]);
    const after = plan([zone('a'), zone('b', { redTags: [tag('t1')] })]);

    expect(planChanges(before, after)).toMatchObject({ redTags: ['t1'], removedRedTags: ['t1'] });
  });

  it('names the parts of the drawing that differ', () => {
    const before = plan([], { floor: '1', walls: [{ id: 'w1', from: 'c1', to: 'c2', thickness: 12 }] });
    const after = plan([], { floor: '1', name: 'Ground floor', walls: [] });

    expect(planChanges(before, after)).toEqual({ ...nothing, parts: ['name', 'walls'] });
  });
});
