/**
 * What a 5S check found, as lines for the checklist of the fix (task_checklist_items). Whoever puts the area right
 * reads what fell short on the task itself instead of opening the check (audit-records.ts correctiveWorkFor). Pure
 * functions; the same rule of falling short as the web (auditAnswers.ts fellShort) and the phone (five_s_model.dart
 * shortfallsOf).
 */
import { DEFAULT_MAX_SCORE } from './audit-score';
import { AuditRun } from './entities/audit-run.entity';
import { AuditTemplate } from './entities/audit-template.entity';
import { MAX_CHECKLIST_TEXT } from './project-plan';

/** One line per question that fell short: «question: what was missing (2/5)». One that did not apply is no finding. */
export const findingLines = (questions: AuditTemplate['questions'] | undefined, answers: AuditRun['answers'] | undefined): string[] => {
  const given = new Map((answers ?? []).map((answer) => [answer.questionId, answer]));
  return (questions ?? []).flatMap((question) => {
    const answer = given.get(question.id);
    if (question.type === 'text' || answer?.notApplicable) return [];

    let mark = '';
    if (question.type === 'score') {
      const outOf = question.maxScore || DEFAULT_MAX_SCORE;
      const points = Number(answer?.value) || 0;
      if (points >= outOf) return [];
      mark = ` (${points}/${outOf})`;
    } else if (answer?.value === true || answer?.value === 'yes') {
      return [];
    }

    // The mark is kept whole; it is the words that are cut to what a line holds.
    const words = [question.text.trim(), answer?.note?.trim()].filter(Boolean).join(': ');
    return [words.slice(0, MAX_CHECKLIST_TEXT - mark.length) + mark];
  });
};

/** The findings not already standing open on the task, so a second check of the same fault does not list it twice. */
export const linesToAdd = (found: string[], existing: Array<{ text: string; doneAt?: Date | null }>) => {
  const open = new Set(existing.filter((line) => !line.doneAt).map((line) => line.text));
  return [...new Set(found)].filter((line) => !open.has(line));
};
