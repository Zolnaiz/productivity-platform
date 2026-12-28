/**
 * "Таны шийдвэр хүлээж байна": everything that waits for this manager in one list (managerDay.ts decisionsFor), each
 * decided on its own line - work with nobody on it given to somebody, a request approved or returned, an idea taken
 * up or put off, an expense approved. What needs reading first (documents, a fix nobody moves) opens the task.
 *
 * The rules stay the server's: a refusal is said on the line it belongs to, and the line stays.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { financeService } from '../../services/finance.service';
import { ideaService } from '../../services/idea.service';
import { requestsService } from '../../services/requests.service';
import { memberName } from '../../types/people.types';
import { localDay } from '../../utils/localDay';
import Button from '../common/Button';
import { buttonClass } from '../common/buttonStyles';
import Panel from '../common/Panel';
import { raisedTitle } from '../common/raisedText';
import { dueInWords } from './myDay';
import { Decision, decisionsFor } from './managerDay';
import { DECISIONS_ID } from './ManagerFigures';
import type { ChangeHome, HomeDay, HomeFailures } from './useHomeDay';

/** Lines shown before "show the rest". */
const SHOWN = 6;

interface DecisionListProps {
  day: HomeDay;
  failed: HomeFailures;
  change: ChangeHome;
  assign: (taskId: string, userId: string) => Promise<'given' | 'asked'>;
}

const DecisionList: React.FC<DecisionListProps> = ({ day, failed, change, assign }) => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Who each unassigned task is about to go to; the person with the most room until somebody else is picked. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  /** The request being returned, and the reason, which the requester is owed. */
  const [returning, setReturning] = useState<{ id: string; note: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  if (!user?.id || !day.tasks) return null;

  const today = localDay();
  const decisions = decisionsFor(day, user.id, today, hasPermission('deliverables:review'));
  // "Nothing waits for you" is said only when every list it stands on has been read.
  const lists = [
    'requests' as const,
    ...(hasPermission('ideas:review') ? ['ideas' as const] : []),
    ...(hasPermission('expenses:update') ? ['expenses' as const] : []),
  ];
  const notRead = lists.some((key) => failed.has(key));
  const whole = lists.every((key) => day[key]);
  const shown = all ? decisions : decisions.slice(0, SHOWN);

  const hoursOf = new Map((day.team ?? []).map((person) => [person.userId, person.hours]));
  const people = (day.members ?? [])
    .filter((member) => member.role !== 'viewer')
    .map((member) => ({ id: member.id, name: memberName(member), hours: hoursOf.get(member.id) ?? 0 }))
    .sort((a, b) => a.hours - b.hours || a.name.localeCompare(b.name));
  const nameOf = (id?: string | null) => people.find((person) => person.id === id)?.name ?? t('requests.someone');
  /** An expense's submitter: the demo keeps a name there, the server an id. */
  const submitterOf = (id: string) => people.find((person) => person.id === id)?.name ?? (/^[0-9a-f-]{36}$/i.test(id) ? t('requests.someone') : id);
  const projectOf = (id?: string) => day.projects?.find((project) => project.id === id)?.name;

  const decide = async (id: string, act: () => Promise<unknown>) => {
    setBusy(id);
    setErrors((current) => ({ ...current, [id]: '' }));
    setNotice(null);
    try {
      await act();
    } catch (failure) {
      setErrors((current) => ({ ...current, [id]: apiErrorMessage(failure, t) }));
    } finally {
      setBusy(null);
    }
  };

  const give = (taskId: string, userId: string, id: string) =>
    decide(id, async () => {
      if ((await assign(taskId, userId)) === 'asked') setNotice(t('tasks.requestSent'));
    });

  const closeRequest = (requestId: string) => change('requests', (rows) => rows.filter((row) => row.id !== requestId));

  /** What a line says, and the buttons that settle it. */
  const lineOf = (decision: Decision): { kind: string; title: string; about: string; buttons: React.ReactNode } => {
    const disabled = busy === decision.id;
    const open = (taskId: string, label: string) => (
      <Link to={`/tasks/${taskId}`} className={buttonClass({ variant: 'outline', size: 'touch' })}>
        {label}
      </Link>
    );

    switch (decision.kind) {
      case 'unassigned': {
        const { task } = decision;
        const due = task.dueDate?.slice(0, 10) ?? '';
        const to = picked[task.id] ?? people[0]?.id ?? '';
        return {
          kind: t('decisions.kind.unassigned'),
          title: raisedTitle(task, t),
          about: [projectOf(task.projectId), due && (due === today ? t('decisions.dueToday') : dueInWords(due, today, t))].filter(Boolean).join(', '),
          buttons: people.length ? (
            <>
              <select
                aria-label={t('decisions.giveTo', { title: raisedTitle(task, t) })}
                value={to}
                disabled={disabled}
                onChange={(event) => setPicked((current) => ({ ...current, [task.id]: event.target.value }))}
                className="min-h-[44px] max-w-full rounded-lg border border-gray-300 bg-white px-3 text-[15px] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
              >
                {people.map((person) => (
                  <option key={person.id} value={person.id}>
                    {t('decisions.personHours', { name: person.name, hours: person.hours })}
                  </option>
                ))}
              </select>
              <Button type="button" size="touch" disabled={disabled} onClick={() => void give(task.id, to, decision.id)}>
                {t('decisions.give')}
              </Button>
            </>
          ) : (
            open(task.id, t('decisions.open'))
          ),
        };
      }
      case 'request': {
        const { request, waited } = decision;
        return {
          kind: t('decisions.kind.request', { type: t(`requests.type.${request.type}`) }),
          title: request.subject,
          about: [nameOf(request.requesterId), waited ? t('decisions.waited', { count: waited }) : t('decisions.sentToday'), request.reason].filter(Boolean).join(', '),
          buttons: (
            <>
              <Button type="button" size="touch" variant="outline" disabled={disabled} onClick={() => setReturning({ id: request.id, note: '' })}>
                {t('requests.return')}
              </Button>
              <Button
                type="button"
                size="touch"
                disabled={disabled}
                onClick={() =>
                  void decide(decision.id, async () => {
                    await requestsService.approve(request.id);
                    closeRequest(request.id);
                  })
                }
              >
                {t('requests.approve')}
              </Button>
            </>
          ),
        };
      }
      case 'review':
      case 'handedIn': {
        const { task, waited } = decision;
        return {
          kind: t(`decisions.kind.${decision.kind}`),
          title: raisedTitle(task, t),
          about: [nameOf(task.assigneeId), waited ? t('decisions.waited', { count: waited }) : t('decisions.sentToday')].join(', '),
          buttons: open(task.id, t('decisions.review')),
        };
      }
      case 'idea': {
        const { idea } = decision;
        const settle = (status: 'approved' | 'declined') =>
          void decide(decision.id, async () => {
            const saved = await ideaService.reviewIdea(idea.id, { status });
            change('ideas', (rows) => rows.map((row) => (row.id === idea.id ? { ...row, ...saved } : row)));
          });
        return {
          kind: t('decisions.kind.idea'),
          title: idea.title,
          about: [nameOf(idea.authorId), idea.benefit].filter(Boolean).join(', '),
          buttons: (
            <>
              <Button type="button" size="touch" variant="outline" disabled={disabled} onClick={() => settle('declined')}>
                {t('ideas.decline')}
              </Button>
              <Button type="button" size="touch" disabled={disabled} onClick={() => settle('approved')}>
                {t('ideas.takeUp')}
              </Button>
            </>
          ),
        };
      }
      case 'stalled': {
        const { task, idle } = decision;
        return {
          kind: t('decisions.kind.stalled'),
          title: raisedTitle(task, t),
          about: t('decisions.idle', { count: idle, name: nameOf(task.assigneeId) }),
          buttons: open(task.id, t('decisions.open')),
        };
      }
      case 'expense': {
        const { expense } = decision;
        const settle = (status: 'approved' | 'rejected') =>
          void decide(decision.id, async () => {
            await financeService.updateExpense(expense.id, { status });
            change('expenses', (rows) => rows.map((row) => (row.id === expense.id ? { ...row, status } : row)));
          });
        return {
          kind: t('decisions.kind.expense'),
          title: expense.title,
          about: [submitterOf(expense.submittedBy), t(`expenses.categories.${expense.category}`), t('decisions.amount', { amount: expense.amount.toLocaleString('en-US') })].join(', '),
          buttons: (
            <>
              <Button type="button" size="touch" variant="outline" disabled={disabled} onClick={() => settle('rejected')}>
                {t('expenses.reject')}
              </Button>
              <Button type="button" size="touch" disabled={disabled} onClick={() => settle('approved')}>
                {t('expenses.approve')}
              </Button>
            </>
          ),
        };
      }
    }
  };

  return (
    <Panel id={DECISIONS_ID} title={t('decisions.title')} data-testid="decisions">
      {notice && (
        <p role="status" className="mx-5 mb-3 rounded-lg bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          {notice}
        </p>
      )}
      {notRead && (
        <p role="alert" className="mx-5 mb-3 text-sm text-amber-800 dark:text-amber-300">
          {t('decisions.notAllRead')}
        </p>
      )}
      <ul>
        {shown.map((decision) => {
          const line = lineOf(decision);
          const returned = decision.kind === 'request' && returning?.id === decision.request.id ? returning : null;
          return (
            <li key={decision.id} data-testid={`decision-${decision.kind}`} className="border-t border-gray-100 px-5 py-3.5 dark:border-gray-700">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-[280px]">
                  <span className="block text-[13px] font-semibold text-blue-700 dark:text-blue-300">{line.kind}</span>
                  <span className="mt-0.5 block break-words text-base font-medium text-gray-900 dark:text-white">{line.title}</span>
                  <span className="block break-words text-sm text-gray-600 dark:text-gray-400">{line.about}</span>
                </div>
                {!returned && <div className="flex max-w-full flex-wrap gap-2">{line.buttons}</div>}
              </div>
              {returned && (
                <form
                  className="mt-3 flex flex-wrap gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!returned.note.trim()) return;
                    void decide(decision.id, async () => {
                      await requestsService.returnRequest(returned.id, returned.note.trim());
                      setReturning(null);
                      closeRequest(returned.id);
                    });
                  }}
                >
                  <input
                    autoFocus
                    value={returned.note}
                    onChange={(event) => setReturning({ ...returned, note: event.target.value })}
                    aria-label={t('decisions.whyReturn')}
                    placeholder={t('decisions.whyReturn')}
                    className="min-h-[44px] min-w-0 flex-1 basis-[220px] rounded-lg border border-gray-300 bg-white px-3 text-[15px] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                  />
                  <Button type="button" size="touch" variant="outline" onClick={() => setReturning(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" size="touch" disabled={!returned.note.trim() || busy === decision.id}>
                    {t('requests.return')}
                  </Button>
                </form>
              )}
              {errors[decision.id] && (
                <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
                  {errors[decision.id]}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {whole && !decisions.length && <p className="px-5 pb-5 text-[15px] text-gray-600 dark:text-gray-400">{t('decisions.none')}</p>}
      {shown.length < decisions.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="min-h-[44px] w-full border-t border-gray-100 px-5 pb-1 text-left text-[15px] font-medium text-blue-700 hover:underline dark:border-gray-700 dark:text-blue-300"
        >
          {t('common.showRest', { count: decisions.length - shown.length })}
        </button>
      )}
    </Panel>
  );
};

export default DecisionList;
