/** Unit tests for the KPI side of directives.ts: who may tie a directive to an indicator, and when. */
import { indicatorLinkRefusal } from './directives';

const directive = { createdBy: 'boss', assigneeId: 'manager', status: 'sent' };

describe('directive KPIs', () => {
  it('the boss ties a KPI on from the start, the manager once they accepted it, nobody after it is done', () => {
    expect(indicatorLinkRefusal(directive, 'boss')).toBeNull();
    expect(indicatorLinkRefusal(directive, 'manager')).toBe('wrong_state');
    expect(indicatorLinkRefusal({ ...directive, status: 'accepted' }, 'manager')).toBeNull();
    expect(indicatorLinkRefusal({ ...directive, status: 'done' }, 'boss')).toBe('wrong_state');
    expect(indicatorLinkRefusal(directive, 'someone')).toBe('not_yours');
  });
});
