/**
 * The questions of a checklist with answers to tap: scores and yes/no as buttons, notes as text. Used where a 5S
 * checklist is walked, at the area and at a desk, and where an assessment is answered.
 *
 * Nothing is chosen to begin with. A slider standing at 0 or a list standing at "No" looks answered, and an untouched
 * form went in as an audit of 0 %.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditTemplate } from '../../types/operations.types';
import { AuditAnswers, DEFAULT_MAX_SCORE } from '../fives/auditAnswers';

type Question = AuditTemplate['questions'][number];

interface ChecklistQuestionsProps {
  questions: Question[];
  answers: AuditAnswers;
  onAnswer: (questionId: string, value: string) => void;
  /** Ids of the questions left out when somebody tried to finish; marked until they are answered. */
  missing?: string[];
}

/** Past ten a row of buttons is slower than typing the number. */
const MOST_BUTTONS = 10;

const elementId = (questionId: string) => `checklist-question-${questionId}`;

/** Puts the person at a question, on its first answer. */
export const goToQuestion = (questionId: string) =>
  document.getElementById(elementId(questionId))?.querySelector<HTMLElement>('button, input')?.focus();

const buttonTone = (chosen: boolean) =>
  chosen
    ? 'border-blue-600 bg-blue-600 text-white'
    : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-200';

const ChecklistQuestions: React.FC<ChecklistQuestionsProps> = ({ questions, answers, onAnswer, missing = [] }) => {
  const { t } = useTranslation();

  const choice = (question: Question, value: string, label: string, size: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={answers[question.id] === value}
      className={`rounded-lg border text-sm ${size} ${buttonTone(answers[question.id] === value)}`}
      onClick={() => onAnswer(question.id, value)}
    >
      {label}
    </button>
  );

  return (
    <ol className="space-y-4">
      {questions.map((question, index) => {
        const isMissing = missing.includes(question.id) && !answers[question.id];
        const most = question.maxScore || DEFAULT_MAX_SCORE;

        return (
          <li
            key={question.id}
            id={elementId(question.id)}
            className={isMissing ? 'rounded-lg border border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/30' : ''}
          >
            <p className="text-sm text-gray-800 dark:text-gray-200">
              {index + 1}. {question.text}
              {isMissing && (
                <span className="ml-2 font-medium text-amber-800 dark:text-amber-300">{t('zone.auditNotAnswered')}</span>
              )}
            </p>

            {/* Each set of answers named by its question: a row of bare
                numbers says nothing to somebody hearing it read out. */}
            {question.type === 'score' && most <= MOST_BUTTONS && (
              <div
                className="mt-2 grid gap-2"
                // Six to a row, so 0 to 5 stays on one line on a phone; no wider than a thumb needs.
                style={{ gridTemplateColumns: `repeat(${Math.min(most + 1, 6)}, minmax(0, 2.75rem))` }}
                role="group"
                aria-label={question.text}
              >
                {Array.from({ length: most + 1 }, (_, value) =>
                  choice(question, String(value), String(value), 'h-11 tabular-nums'),
                )}
              </div>
            )}

            {question.type === 'score' && most > MOST_BUTTONS && (
              <label className="mt-2 flex items-center gap-2 text-sm text-gray-500">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={most}
                  aria-label={question.text}
                  className="h-11 w-24 rounded-lg border border-gray-300 px-3 text-base tabular-nums dark:border-gray-600 dark:bg-gray-900"
                  value={answers[question.id] ?? ''}
                  onChange={(event) => onAnswer(question.id, event.target.value)}
                />
                / {most}
              </label>
            )}

            {question.type === 'yes_no' && (
              <div className="mt-2 flex max-w-sm gap-2" role="group" aria-label={question.text}>
                {choice(question, 'yes', t('zone.auditYes'), 'flex-1 py-3')}
                {choice(question, 'no', t('zone.auditNo'), 'flex-1 py-3')}
              </div>
            )}

            {question.type === 'text' && (
              <textarea
                className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-base dark:border-gray-600 dark:bg-gray-900"
                rows={2}
                aria-label={question.text}
                value={answers[question.id] || ''}
                onChange={(event) => onAnswer(question.id, event.target.value)}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
};

export default ChecklistQuestions;
