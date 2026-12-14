/**
 * HR analytics (PLAN_V2 M10, §14): the organisation's people figures in one place - level distribution, grade
 * structure, KPI achievement by department, training needs, people ready for promotion, credit use, retention and the
 * average feeling - each a count or an average, never one person's private number. Pure aggregations over rows the
 * service has loaded; hr-analytics.spec.ts states them.
 *
 * Small groups are not shown: a department's average from fewer than MIN_GROUP people, like a feeling average,
 * would say what one person scored (the same rule as the SUS results and people.ts groupAverage).
 */
export const MIN_GROUP = 3;

/** How many people are at each level Q1-Q5, and how many have none yet. */
export const levelDistribution = (levels: Array<number | null | undefined>) => {
  const counts: Record<string, number> = { Q1: 0, Q2: 0, Q3: 0, Q4: 0, Q5: 0, none: 0 };
  for (const level of levels) counts[level && level >= 1 && level <= 5 ? `Q${level}` : 'none'] += 1;
  return counts;
};

/** Positions per grade band, approved only (a proposed grade is not yet the structure). */
export const gradeStructure = (positions: Array<{ gradeBand: string | null; gradeStatus: string }>) => {
  const counts: Record<string, number> = { G1: 0, G2: 0, G3: 0, G4: 0, G5: 0, ungraded: 0 };
  for (const row of positions) counts[row.gradeStatus === 'approved' && row.gradeBand ? row.gradeBand : 'ungraded'] += 1;
  return counts;
};

/**
 * The average KPI score per department for a period, from each person's period score. A department with fewer than
 * MIN_GROUP scored people shows no number, only how many were scored.
 */
export const kpiByDepartment = (scores: Array<{ departmentId: string | null; departmentName: string; score: number | null }>) => {
  const groups = new Map<string, { name: string; values: number[] }>();
  for (const row of scores) {
    if (row.score === null) continue;
    const key = row.departmentId ?? 'none';
    const group = groups.get(key) ?? { name: row.departmentName, values: [] };
    group.values.push(row.score);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([id, group]) => ({
      departmentId: id === 'none' ? null : id,
      name: group.name,
      people: group.values.length,
      average: group.values.length >= MIN_GROUP ? Math.round((group.values.reduce((sum, v) => sum + v, 0) / group.values.length) * 10) / 10 : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

/** Retention over a window: who was there at its start, how many of them are still active, and who joined. */
export const retention = (people: Array<{ joinedOn: string; active: boolean; leftOn?: string | null }>, from: string, to: string) => {
  const atStart = people.filter((p) => p.joinedOn < from && (!p.leftOn || p.leftOn >= from));
  const stayed = atStart.filter((p) => p.active || (p.leftOn && p.leftOn > to));
  return {
    atStart: atStart.length,
    stayed: stayed.length,
    rate: atStart.length ? Math.round((stayed.length / atStart.length) * 1000) / 10 : null,
    joined: people.filter((p) => p.joinedOn >= from && p.joinedOn <= to).length,
  };
};

/** Credit use: earned and spent across the organisation, and how many people spent any. */
export const creditUse = (lines: Array<{ userId: string; amount: number; reason: string }>) => {
  const spent = lines.filter((line) => line.reason === 'spend');
  return {
    earned: lines.filter((line) => line.amount > 0 && line.reason !== 'reversal').reduce((sum, line) => sum + line.amount, 0),
    spent: spent.reduce((sum, line) => sum - line.amount, 0),
    spenders: new Set(spent.map((line) => line.userId)).size,
  };
};

/**
 * Rows for a CSV file: a header and one line per row, every cell quoted.
 *
 * Department and skill names are typed by people, so text that a spreadsheet
 * would run as a formula (=, +, -, @ first) is marked as text with a leading
 * apostrophe; plain signed numbers are left alone. The controller puts the
 * byte-order mark in front. The web's own exports follow the same rules
 * (admin-web/src/utils/csvFile.ts).
 */
export const toCsv = (header: string[], rows: Array<Array<string | number | null>>) => {
  const cell = (value: string | number | null) => {
    let text = String(value ?? '');
    if (typeof value === 'string' && text.length > 1 && /^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?%?$/.test(text)) {
      text = `'${text}`;
    }
    return `"${text.replace(/"/g, '""')}"`;
  };
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\n');
};
