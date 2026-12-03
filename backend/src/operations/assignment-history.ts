/**
 * Where a person has worked (PLAN_V2 M1 "томилгоо … түүх хадгалагдана", M13 "томилгооны түүх үлдэнэ"): every change
 * of their position, department or team is kept as a line - what it was, what it became, who changed it, why and
 * when - so "who worked where, from when to when" can always be answered, even after the department is renamed.
 *
 *   change   one field moved: position "Welder" → "Lead welder", by the approver, reason promotion
 *   timeline per field, newest first: [{value, label, from, to}] - the current one has no end; the first known one
 *            starts when it is first seen changed (what came before the history began has no start date)
 *
 * Labels are kept as they read at the time of the change: a department renamed later does not rewrite the past.
 * Pure functions; AssignmentHistoryService (and UsersService, for a title edited on the account) save the lines;
 * assignment-history.spec.ts states the rules.
 */

export const ASSIGNMENT_FIELDS = ['position', 'department', 'team'] as const;
export type AssignmentField = (typeof ASSIGNMENT_FIELDS)[number];

/** Why it changed: on the organisation map, by an approved promotion, by an edit of the account or the profile. */
export const ASSIGNMENT_REASONS = ['map', 'promotion', 'account', 'profile', 'setup'] as const;
export type AssignmentReason = (typeof ASSIGNMENT_REASONS)[number];

/** Lines read back for one person; older ones stay in the table. */
export const MAX_HISTORY = 200;

/** Where a person is: their title, department and team, each with the words to show for it. */
export interface Placement {
  position?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  teamId?: string | null;
  teamName?: string | null;
}

export interface AssignmentChange {
  field: AssignmentField;
  fromValue: string | null;
  toValue: string | null;
  fromLabel: string | null;
  toLabel: string | null;
}

/** A saved line, as the timeline reads it. */
export interface AssignmentLine extends AssignmentChange {
  changedBy: string;
  reason: string;
  createdAt: Date | string;
}

export interface AssignmentPeriod {
  value: string | null;
  label: string | null;
  /** When it began; null for the one held before the history begins. */
  from: string | null;
  /** When it ended; null for the current one. */
  to: string | null;
  changedBy: string | null;
  reason: string | null;
}

/** Empty, blank and missing are one state: none. Titles are compared trimmed. */
const clean = (value: string | null | undefined) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? text.slice(0, 160) : null;
};

/**
 * The fields that differ between where a person was and where they are now. A field the caller did not supply in
 * `after` (undefined) was not touched and is never a change.
 */
export const changesBetween = (before: Placement, after: Placement): AssignmentChange[] => {
  const pairs: Array<[AssignmentField, string | null | undefined, string | null | undefined, string | null | undefined, string | null | undefined]> = [
    ['position', before.position, after.position, before.position, after.position],
    ['department', before.departmentId, after.departmentId, before.departmentName, after.departmentName],
    ['team', before.teamId, after.teamId, before.teamName, after.teamName],
  ];
  const changes: AssignmentChange[] = [];
  for (const [field, from, to, fromLabel, toLabel] of pairs) {
    if (to === undefined) continue;
    const fromValue = clean(from);
    const toValue = clean(to);
    if (fromValue === toValue) continue;
    changes.push({ field, fromValue, toValue, fromLabel: fromValue ? clean(fromLabel) ?? fromValue : null, toLabel: toValue ? clean(toLabel) ?? toValue : null });
  }
  return changes;
};

const dayOf = (value: Date | string) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const timeOf = (value: Date | string) => (value instanceof Date ? value.getTime() : Date.parse(String(value)));

/**
 * Each field's periods, newest first. Lines are read in the order they happened; each opens a period and closes the
 * one before it. The value held before the first line is a period too, with no start - unless it was none.
 */
export const timeline = (lines: AssignmentLine[]): Record<AssignmentField, AssignmentPeriod[]> => {
  const result = { position: [], department: [], team: [] } as Record<AssignmentField, AssignmentPeriod[]>;
  const ordered = [...lines].sort((a, b) => timeOf(a.createdAt) - timeOf(b.createdAt));
  for (const field of ASSIGNMENT_FIELDS) {
    const mine = ordered.filter((line) => line.field === field);
    const periods: AssignmentPeriod[] = [];
    if (mine.length && mine[0].fromValue !== null) {
      periods.push({ value: mine[0].fromValue, label: mine[0].fromLabel, from: null, to: dayOf(mine[0].createdAt), changedBy: null, reason: null });
    }
    mine.forEach((line, index) => {
      if (line.toValue === null) return;
      const next = mine[index + 1];
      periods.push({
        value: line.toValue,
        label: line.toLabel,
        from: dayOf(line.createdAt),
        to: next ? dayOf(next.createdAt) : null,
        changedBy: line.changedBy,
        reason: line.reason,
      });
    });
    result[field] = periods.reverse();
  }
  return result;
};
