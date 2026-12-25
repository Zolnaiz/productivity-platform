/**
 * Demo data: the checks behind each demo area's score (fiveSLayoutDemoSeed.ts), so its card has a line to draw and a
 * change to show. The last of each is the score and day written on the area; the ones before it end in May, as the
 * demo's own story begins in June. B02 has none: it is the demo's area nobody has checked yet.
 */
import type { AuditRun } from '../types/operations.types';

/** An area's checks before June as points out of the checklist's fifteen, oldest first up to `until`, then its last one. */
const HISTORY: Array<{ zoneId: string; place: string; everyDays: number; until: string; points: number[]; last: { on: string; score: number } }> = [
  { zoneId: 'zone-1', place: 'A01 - Reception', everyDays: 1, until: '2026-05-29', points: [11, 12, 11, 12, 13, 12, 13, 12, 13, 13, 14], last: { on: '2026-06-24', score: 88 } },
  { zoneId: 'zone-2', place: 'A02 - Workstations', everyDays: 7, until: '2026-05-27', points: [10, 11, 10, 12, 11, 12, 13, 12, 12, 13, 13], last: { on: '2026-06-17', score: 82 } },
  { zoneId: 'zone-3', place: 'A03 - Storage', everyDays: 7, until: '2026-05-29', points: [9, 10, 9, 10, 11, 10, 12, 11, 12, 11, 12], last: { on: '2026-06-12', score: 74 } },
  { zoneId: 'zone-4', place: 'A04 - Meeting room', everyDays: 7, until: '2026-05-26', points: [12, 12, 13, 12, 13, 13, 14, 13, 13, 14, 13], last: { on: '2026-06-23', score: 91 } },
  { zoneId: 'zone-5', place: 'A05 - Break area', everyDays: 1, until: '2026-05-29', points: [11, 11, 12, 11, 12, 12, 13, 12, 12, 13, 12], last: { on: '2026-06-22', score: 86 } },
  { zoneId: 'zone-w1', place: 'B01 - Goods in', everyDays: 7, until: '2026-05-28', points: [12, 11, 12, 11, 10, 11, 12, 11, 12, 11, 11], last: { on: '2026-06-18', score: 76 } },
];

const QUESTIONS = ['q1', 'q2', 'q3'];
const FULL = 15;

/** The points shared out over the three questions, the odd ones to the first. */
const answersFor = (earned: number) =>
  QUESTIONS.map((questionId, index) => ({ questionId, value: Math.floor((earned + QUESTIONS.length - 1 - index) / QUESTIONS.length) }));

export const demoAuditHistory: AuditRun[] = HISTORY.flatMap(({ zoneId, place, everyDays, until, points, last }) => {
  const earlier = points.map((earned, index) => {
    const day = new Date(`${until}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - (points.length - 1 - index) * everyDays);
    return { on: day.toISOString().slice(0, 10), score: Math.round((earned / FULL) * 100) };
  });
  return [...earlier, last].map(
    ({ on, score }, index): AuditRun => ({
      id: `ar-${zoneId}-${index + 1}`,
      templateId: 'a1',
      auditorId: 'u2',
      zoneId,
      location: place,
      status: 'submitted',
      score,
      // Ten in the morning in Ulaanbaatar.
      createdAt: `${on}T02:00:00.000Z`,
      answers: answersFor(Math.round((score / 100) * FULL)),
    }),
  );
});
