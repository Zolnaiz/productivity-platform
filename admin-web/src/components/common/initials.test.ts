import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials';

describe('initialsOf', () => {
  it('takes the first two names, or the email when there is no name', () => {
    expect(initialsOf('Номин Сүхбат')).toBe('НС');
    expect(initialsOf('Батбаяр')).toBe('БА');
    expect(initialsOf(undefined, 'it@example.com')).toBe('IT');
  });
});
