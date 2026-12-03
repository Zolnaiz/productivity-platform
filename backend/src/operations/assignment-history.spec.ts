/** Unit tests for assignment-history.ts: what counts as a change, and the periods a person's history reads as. */
import { AssignmentLine, changesBetween, timeline } from './assignment-history';

const line = (overrides: Partial<AssignmentLine>): AssignmentLine => ({
  field: 'position',
  fromValue: null,
  toValue: null,
  fromLabel: null,
  toLabel: null,
  changedBy: 'admin',
  reason: 'account',
  createdAt: '2026-01-01T09:00:00Z',
  ...overrides,
});

describe('assignment history', () => {
  it('records only the fields that moved, trimmed, with the words of the day', () => {
    const changes = changesBetween(
      { position: 'Welder', departmentId: 'd1', departmentName: 'Workshop', teamId: null },
      { position: ' Welder ', departmentId: 'd2', departmentName: 'Assembly', teamId: 't1', teamName: 'Night shift' },
    );
    expect(changes).toEqual([
      { field: 'department', fromValue: 'd1', toValue: 'd2', fromLabel: 'Workshop', toLabel: 'Assembly' },
      { field: 'team', fromValue: null, toValue: 't1', fromLabel: null, toLabel: 'Night shift' },
    ]);
  });

  it('treats a field the caller did not touch as unchanged, and blank as none', () => {
    expect(changesBetween({ position: 'Welder', teamId: 't1' }, { position: 'Welder' })).toEqual([]);
    expect(changesBetween({ position: '' }, { position: null })).toEqual([]);
    expect(changesBetween({ position: 'Welder' }, { position: '' })).toEqual([
      { field: 'position', fromValue: 'Welder', toValue: null, fromLabel: 'Welder', toLabel: null },
    ]);
  });

  it('reads the periods newest first, the first one starting before the history began', () => {
    const periods = timeline([
      line({ fromValue: 'Lead welder', toValue: 'Foreman', fromLabel: 'Lead welder', toLabel: 'Foreman', reason: 'promotion', createdAt: '2026-09-01T08:00:00Z' }),
      line({ fromValue: 'Welder', toValue: 'Lead welder', fromLabel: 'Welder', toLabel: 'Lead welder', createdAt: '2026-03-15T08:00:00Z' }),
    ]).position;
    expect(periods).toEqual([
      { value: 'Foreman', label: 'Foreman', from: '2026-09-01', to: null, changedBy: 'admin', reason: 'promotion' },
      { value: 'Lead welder', label: 'Lead welder', from: '2026-03-15', to: '2026-09-01', changedBy: 'admin', reason: 'account' },
      { value: 'Welder', label: 'Welder', from: null, to: '2026-03-15', changedBy: null, reason: null },
    ]);
  });

  it('leaves out the time with no team, and keeps each field apart', () => {
    const result = timeline([
      line({ field: 'team', fromValue: null, toValue: 't1', toLabel: 'Day', createdAt: '2026-02-01T00:00:00Z' }),
      line({ field: 'team', fromValue: 't1', toValue: null, fromLabel: 'Day', createdAt: '2026-04-01T00:00:00Z' }),
    ]);
    expect(result.team).toEqual([{ value: 't1', label: 'Day', from: '2026-02-01', to: '2026-04-01', changedBy: 'admin', reason: 'account' }]);
    expect(result.position).toEqual([]);
    expect(result.department).toEqual([]);
  });
});
