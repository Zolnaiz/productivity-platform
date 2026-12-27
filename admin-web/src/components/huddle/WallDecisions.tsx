/**
 * «Өнөөдөр шийдэх 5 зүйл» on the wall screen (wall.ts wallDecisions). Each is settled on its own line in front of
 * everybody: a person or a day is chosen and saved to the task at once, so nobody writes the meeting up afterwards.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import type { WorkTask } from '../../types/operations.types';
import { raisedTitle } from '../common/raisedText';
import type { WallAct, WallDecision } from './wall';
import { wallButton, wallField, wallPanel } from './wallStyles';

interface WallDecisionsProps {
  decisions: WallDecision[];
  /** Whether the tasks have been read: until then the list is not said to be empty. */
  known: boolean;
  people: Array<{ id: string; name: string }>;
  nameOf: (id?: string) => string;
  today: string;
  /** Without it the list is only read. */
  canDecide: boolean;
  onSettled: (taskId: string) => void;
}

const WallDecisions: React.FC<WallDecisionsProps> = ({ decisions, known, people, nameOf, today, canDecide, onSettled }) => {
  const { t } = useTranslation();
  /** The line being settled, and what has been chosen for it. */
  const [open, setOpen] = useState<{ id: string; act: WallAct; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);

  const start = ({ task, act }: WallDecision) => {
    setSaid(null);
    setOpen({ id: task.id, act, value: act === 'due' ? today : (people.find((person) => person.id !== task.assigneeId)?.id ?? '') });
  };

  const save = async (task: WorkTask) => {
    if (!open?.value) return;
    setBusy(true);
    try {
      const saved = await operationsService.updateTask(task.id, open.act === 'due' ? { dueDate: open.value } : { assigneeId: open.value });
      const title = raisedTitle(task, t);
      // Somebody of another department is asked, not given it (useHomeDay assign).
      const asked = Boolean((saved as { assignmentRequest?: unknown })?.assignmentRequest);
      setSaid({
        failed: false,
        text: asked ? t('tasks.requestSent') : t(open.act === 'due' ? 'wall.dueSet' : 'wall.given', { title, date: open.value, name: nameOf(open.value) }),
      });
      setOpen(null);
      onSettled(task.id);
    } catch (failure) {
      setSaid({ failed: true, text: apiErrorMessage(failure, t) });
    } finally {
      setBusy(false);
    }
  };

  const aboutOf = ({ task, late, idle }: WallDecision) =>
    [
      nameOf(task.assigneeId),
      idle !== undefined && t('wall.idle', { count: idle }),
      late !== null && idle === undefined && (late > 0 ? t('myDay.daysLate', { count: late }) : late === 0 ? t('wall.dueToday') : t('wall.dueIn', { count: -late })),
    ]
      .filter(Boolean)
      .join(', ');

  return (
    <section aria-labelledby="wall-decisions" className={`${wallPanel} min-w-0 flex-[2_1_0]`} data-testid="wall-decisions">
      <h2 id="wall-decisions" className="mb-3 text-[1.42em] font-bold">
        {decisions.length ? t('wall.decide', { count: decisions.length }) : t('wall.decideNone')}
      </h2>
      {known && decisions.length === 0 && <p className="text-[1.17em] text-gray-300">{t('wall.nothingToDecide')}</p>}
      <ol>
        {decisions.map((decision, index) => {
          const { task, act } = decision;
          const title = raisedTitle(task, t);
          const editing = open?.id === task.id ? open : null;
          return (
            <li key={task.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-gray-700 py-3.5">
              <span aria-hidden="true" className="flex h-[2.1em] w-[2.1em] shrink-0 items-center justify-center rounded-full bg-gray-700 font-bold">
                {index + 1}
              </span>
              <div className="min-w-0 flex-[1_1_12em]">
                <p className="text-[1.25em] font-semibold leading-tight">{title}</p>
                <p className={task.assigneeId ? 'text-gray-300' : 'text-amber-300'}>{aboutOf(decision)}</p>
              </div>
              {canDecide &&
                (editing ? (
                  <form
                    className="flex flex-wrap items-center gap-2.5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save(task);
                    }}
                  >
                    {act === 'due' ? (
                      <input
                        type="date"
                        autoFocus
                        required
                        min={today}
                        aria-label={t('wall.newDue', { title })}
                        value={editing.value}
                        onChange={(event) => setOpen({ ...editing, value: event.target.value })}
                        className={wallField}
                      />
                    ) : (
                      <select autoFocus aria-label={t('wall.newPerson', { title })} value={editing.value} onChange={(event) => setOpen({ ...editing, value: event.target.value })} className={wallField}>
                        {people
                          .filter((person) => person.id !== task.assigneeId)
                          .map((person) => (
                            <option key={person.id} value={person.id}>
                              {person.name}
                            </option>
                          ))}
                      </select>
                    )}
                    <button type="submit" disabled={busy} className={wallButton('solid')}>
                      {t('common.save')}
                    </button>
                    <button type="button" disabled={busy} onClick={() => setOpen(null)} className={wallButton()}>
                      {t('common.cancel')}
                    </button>
                  </form>
                ) : (
                  <button type="button" aria-label={`${t(`wall.act.${act}`)}: ${title}`} onClick={() => start(decision)} className={wallButton()}>
                    {t(`wall.act.${act}`)}
                  </button>
                ))}
            </li>
          );
        })}
      </ol>
      <p role="status" className={said ? `border-t border-gray-700 pt-3 ${said.failed ? 'text-red-300' : 'text-green-300'}` : 'sr-only'}>
        {said?.text}
      </p>
    </section>
  );
};

export default WallDecisions;
