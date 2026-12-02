/** Unit tests for expected.ts: a change made from an out-of-date view is refused only where it would undo another. */
import { assertNotStale, parseExpected, staleField } from './expected';

describe('expected values', () => {
  it('reads the header as a JSON object and refuses anything else', () => {
    expect(parseExpected(undefined)).toBeNull();
    expect(parseExpected('')).toBeNull();
    expect(parseExpected('{"status":"todo"}')).toEqual({ status: 'todo' });
    for (const bad of ['not json', '[1]', '"todo"', 'null', 'x'.repeat(2001)]) {
      expect(() => parseExpected(bad)).toThrow(expect.objectContaining({ response: expect.objectContaining({ errorCode: 'VALIDATION_FAILED' }) }));
    }
  });

  it('lets a change through when the field is as the client saw it', () => {
    expect(staleField({ status: 'todo' }, { status: 'todo' }, { status: 'done' })).toBeNull();
    expect(staleField(null, { status: 'todo' }, { status: 'done' })).toBeNull();
  });

  it('refuses when the field moved on to something else, naming it', () => {
    // Marked done offline; meanwhile a manager put it back to "todo" after review returned it… to in_progress.
    expect(staleField({ status: 'todo' }, { status: 'in_progress' }, { status: 'done' })).toBe('status');
    expect(() => assertNotStale({ status: 'todo' }, { status: 'blocked' }, { status: 'done' })).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ errorCode: 'EDIT_CONFLICT' }) }),
    );
  });

  it('is no conflict when somebody else already did the same thing', () => {
    expect(staleField({ status: 'todo' }, { status: 'done' }, { status: 'done' })).toBeNull();
  });

  it('ignores fields the record does not have, and compares dates and nulls as sent', () => {
    expect(staleField({ colour: 'red' }, { status: 'todo' }, {})).toBeNull();
    expect(staleField({ doneAt: null }, { doneAt: undefined }, {})).toBeNull();
    const at = new Date('2026-11-30T03:00:00.000Z');
    expect(staleField({ dueDate: '2026-11-30T03:00:00.000Z' }, { dueDate: at }, {})).toBeNull();
  });
});
