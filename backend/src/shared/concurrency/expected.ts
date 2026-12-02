/**
 * A change made from a view that may be out of date (STATUS P3-25): the phone marks a task done in a basement at
 * 10:00 and sends it at 14:00, after a manager returned it for rework at 11:00. Applied as it is, the old change
 * would undo the manager's without either of them knowing.
 *
 * So a client that may be behind says what it saw: header `X-Expected: {"status":"todo"}`. Before the change is
 * written the server compares those fields with the record. Field by field, not by the record's version:
 *   - somebody renaming the task does not block the worker's status change (a different field);
 *   - two changes kept on one phone in a row (todo → in progress → done) each expect what the one before left;
 *   - a field already holding the value being sent is no conflict: two people did the same thing.
 * A field that changed underneath to something else refuses the change with EDIT_CONFLICT (409), and the client
 * shows the person what stands now. A request without the header is written as before.
 */
import { apiError, ErrorCode } from '../errors/api-error';

export const EXPECTED_HEADER = 'x-expected';

/** The header as sent: a JSON object of field → value, or nothing. Anything else is refused, not ignored. */
export const parseExpected = (raw: unknown): Record<string, unknown> | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 2000) throw apiError(ErrorCode.ValidationFailed, 'X-Expected');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw apiError(ErrorCode.ValidationFailed, 'X-Expected');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw apiError(ErrorCode.ValidationFailed, 'X-Expected');
  return value as Record<string, unknown>;
};

/** Dates and missing values compared as the client sent them: ISO strings, and null for absent. */
const plain = (value: unknown) => (value instanceof Date ? value.toISOString() : value ?? null);

/**
 * The first field, among those the client expected and the record has, whose value is neither what the client saw
 * nor what it is now asking for; null when the change may be written.
 */
export const staleField = (
  expected: Record<string, unknown> | null,
  current: Record<string, unknown>,
  wanted: Record<string, unknown>,
): string | null => {
  if (!expected) return null;
  for (const [field, saw] of Object.entries(expected)) {
    if (!(field in current)) continue;
    const now = plain(current[field]);
    if (now === plain(saw)) continue;
    if (field in wanted && now === plain(wanted[field])) continue;
    return field;
  }
  return null;
};

/** Refuses the change when a field it was made from has moved on. */
export const assertNotStale = (
  expected: Record<string, unknown> | null,
  current: Record<string, unknown>,
  wanted: Record<string, unknown>,
) => {
  const field = staleField(expected, current, wanted);
  if (field) throw apiError(ErrorCode.EditConflict, field);
};
