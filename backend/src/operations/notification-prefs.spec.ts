// Which notifications go by e-mail (notification-prefs.ts).
import { categoryOf, cleanPrefs, describePrefs, emailWanted } from './notification-prefs';

describe('notification channels', () => {
  it('sorts every source into a category', () => {
    expect(categoryOf('work_task')).toBe('tasks');
    expect(categoryOf('work_task_ready')).toBe('tasks');
    expect(categoryOf('work_task_review')).toBe('reviews');
    expect(categoryOf('approval_request')).toBe('requests');
    expect(categoryOf('directive')).toBe('directives');
    expect(categoryOf('red_tag')).toBe('quality');
    expect(categoryOf(null, 'daily_digest')).toBe('digests');
    expect(categoryOf('account_deletion')).toBe('other');
  });

  it('e-mails unless turned off; requests and directives always reach the person', () => {
    expect(emailWanted(undefined, 'tasks')).toBe(true);
    expect(emailWanted({ tasks: false }, 'tasks')).toBe(false);
    expect(emailWanted({ requests: false }, 'requests')).toBe(true);
    expect(emailWanted({ directives: false }, 'directives')).toBe(true);
  });

  it('keeps only real choices', () => {
    expect(cleanPrefs({ tasks: false, digests: true, requests: false, nonsense: false, quality: 'no' })).toEqual({ tasks: false, digests: true });
    expect(cleanPrefs(null)).toEqual({});
  });

  it('describes every category for the settings screen', () => {
    const rows = describePrefs({ digests: false });
    expect(rows.find((row) => row.category === 'digests')).toEqual({ category: 'digests', email: false, locked: false });
    expect(rows.find((row) => row.category === 'requests')).toEqual({ category: 'requests', email: true, locked: true });
  });
});
