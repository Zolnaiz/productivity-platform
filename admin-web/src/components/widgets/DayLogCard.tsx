/**
 * "Өнөөдрийн бүртгэл": the day written up in one go. It starts from the tasks finished today (myDay.ts logLinesFor),
 * each ticked with the hours it took; the person says how long the whole day was and, if they like, a word more. What
 * the tasks do not account for is saved as one more entry, so the day's hours add up to what was said
 * (POST /work-logs/day, all or nothing). Once written it shows the day's total, and asks again only when another
 * task is finished.
 *
 * The total is never filled in by a guess: it is the person's to say, because the monthly report's output per hour
 * stands on it. Only a day already written up starts from what it holds.
 */
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import { DayLogEntry } from '../../types/operations.types';
import { localDay } from '../../utils/localDay';
import Button from '../common/Button';
import Panel from '../common/Panel';
import { raisedTitle } from '../common/raisedText';
import { hoursBetween, logLinesFor } from './myDay';
import type { ChangeHome, HomeDay } from './useHomeDay';

/** The usual lengths of a day, one press each; anything else is typed. */
const TOTALS = [4, 6, 7.5, 8];

interface DayLogCardProps {
  day: HomeDay;
  change: ChangeHome;
}

/** What the person changed on a line; the rest of it follows the task. */
interface LineChange {
  skipped?: boolean;
  hours?: string;
}

const round = (hours: number) => Math.round(hours * 100) / 100;

const DayLogCard: React.FC<DayLogCardProps> = ({ day, change }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const me = user?.id ?? '';
  const today = localDay();
  const [changes, setChanges] = useState<Record<string, LineChange>>({});
  const [note, setNote] = useState('');
  /** A preset, or what is typed under "other"; null until the person says. */
  const [total, setTotal] = useState<number | null>(null);
  const [other, setOther] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { workLogs, timeEntries, tasks } = day;
  const lines = useMemo(
    () => (tasks && workLogs && timeEntries ? logLinesFor(tasks, workLogs, timeEntries, me, today) : []),
    [tasks, workLogs, timeEntries, me, today],
  );

  // Without the logs there is no telling whether today is already written.
  if (!me || !workLogs || !timeEntries) return null;

  const recorded = hoursBetween(workLogs, timeEntries, me, today, today);
  const written = workLogs.some((log) => log.userId === me && log.logDate?.slice(0, 10) === today);
  const taken = lines
    .filter(({ task }) => !changes[task.id]?.skipped)
    .map(({ task, hours }) => ({ task, hours: changes[task.id]?.hours !== undefined ? Number(changes[task.id].hours) || 0 : hours }));
  const onTasks = round(taken.reduce((sum, line) => sum + line.hours, 0));
  // Written up once already: what was finished since adds to it. Otherwise nobody has said, and nothing is chosen.
  const said = other !== null ? Number(other.replace(',', '.')) : total ?? (recorded ? round(recorded + onTasks) : null);
  const typing = other !== null || (said !== null && !TOTALS.includes(said));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (said === null || !Number.isFinite(said) || said <= 0 || said > 24) return setError(t('dayLog.sayTotal'));
    // Hours nobody has accounted for: neither clocked earlier today nor on a ticked task.
    const rest = round(said - recorded - onTasks);
    if (rest < 0) return setError(t('dayLog.moreThanTotal', { hours: round(recorded + onTasks) }));
    if (rest > 0 && !note.trim() && !taken.length) return setError(t('dayLog.sayWhat'));

    const entries: DayLogEntry[] = taken.map(({ task, hours }) => ({ taskId: task.id, summary: raisedTitle(task, t), hours }));
    if (rest > 0 || note.trim()) entries.push({ summary: note.trim() || t('dayLog.otherWork'), hours: rest });
    if (!entries.length) return setError(t('dayLog.sayWhat'));

    setSaving(true);
    setError(null);
    try {
      const saved = await operationsService.createDayLog(today, entries);
      change('workLogs', (logs) => [...saved.map((each) => each.workLog), ...logs]);
      change('timeEntries', (current) => [...saved.map((each) => each.timeEntry), ...current]);
      setChanges({});
      setNote('');
      setTotal(null);
      setOther(null);
      setAgain(false);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setSaving(false);
    }
  };

  const badge = (
    <span
      className={`rounded-md px-2.5 py-1 text-[13px] font-semibold ${
        written ? 'bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-100' : 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'
      }`}
    >
      {t(written ? 'dayLog.written' : 'dayLog.notWritten')}
    </span>
  );

  if (written && !lines.length && !again) {
    return (
      <Panel id="day-log" title={t('dayLog.title')} action={badge} padded data-testid="day-log">
        <p className="text-[15px] text-gray-700 dark:text-gray-300">{t('dayLog.recorded', { hours: recorded })}</p>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <button type="button" onClick={() => setAgain(true)} className="min-h-[44px] text-[15px] font-medium text-blue-700 hover:underline dark:text-blue-300">
            {t('dayLog.addMore')}
          </button>
          <Link to="/work-logs" className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-blue-700 hover:underline dark:text-blue-300">
            {t('dayLog.seeAll')}
          </Link>
        </div>
      </Panel>
    );
  }

  const tile = 'relative flex min-h-[44px] flex-1 basis-[52px] cursor-pointer items-center justify-center rounded-lg border px-2 text-[15px] font-semibold focus-within:ring-2 focus-within:ring-blue-500';
  const tileTone = (chosen: boolean) =>
    chosen
      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/50 dark:text-blue-200'
      : 'border-gray-300 bg-white text-gray-800 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200';

  return (
    <Panel id="day-log" title={t('dayLog.title')} action={badge} padded data-testid="day-log">
      <form onSubmit={save} noValidate>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t(lines.length ? 'dayLog.fromFinished' : 'dayLog.nothingFinished')}</p>
        <ul>
          {lines.map(({ task, hours }) => {
            const name = raisedTitle(task, t);
            const skipped = Boolean(changes[task.id]?.skipped);
            const alter = (next: LineChange) => setChanges((current) => ({ ...current, [task.id]: { ...current[task.id], ...next } }));
            return (
              <li key={task.id} className="flex min-h-[44px] items-center gap-3 text-[15px]">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1.5 text-gray-900 dark:text-white">
                  <input type="checkbox" checked={!skipped} onChange={() => alter({ skipped: !skipped })} className="h-5 w-5 shrink-0 accent-blue-600" />
                  <span className="min-w-0 break-words">{name}</span>
                </label>
                <span className="flex shrink-0 items-center gap-1.5 text-sm text-gray-600 dark:text-gray-400">
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    inputMode="decimal"
                    disabled={skipped}
                    value={changes[task.id]?.hours ?? String(hours)}
                    onChange={(event) => alter({ hours: event.target.value })}
                    aria-label={t('dayLog.hoursOn', { title: name })}
                    className="h-9 w-16 rounded-md border border-gray-300 bg-white px-2 text-right tabular-nums text-gray-900 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                  />
                  {t('dayLog.hourShort')}
                </span>
              </li>
            );
          })}
        </ul>

        <label htmlFor="day-log-note" className="mt-2 block text-sm font-medium text-gray-900 dark:text-white">
          {t(lines.length ? 'dayLog.note' : 'dayLog.whatDone')}
        </label>
        <textarea
          id="day-log-note"
          rows={2}
          maxLength={4000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="mt-1.5 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-[15px] text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
        />

        <fieldset className="mt-3.5">
          <legend className="mb-1.5 text-sm font-medium text-gray-900 dark:text-white">{t('dayLog.total')}</legend>
          <div className="flex flex-wrap gap-2">
            {TOTALS.map((hours) => {
              const chosen = !typing && said === hours;
              return (
                <label key={hours} className={`${tile} ${tileTone(chosen)}`}>
                  <input
                    type="radio"
                    name="day-log-total"
                    checked={chosen}
                    onChange={() => {
                      setOther(null);
                      setTotal(hours);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  {hours}
                </label>
              );
            })}
            <label className={`${tile} ${tileTone(typing)}`}>
              <input
                type="radio"
                name="day-log-total"
                checked={typing}
                onChange={() => setOther(String(said ?? ''))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              {t('dayLog.other')}
            </label>
          </div>
          {typing && (
            <input
              type="number"
              min={0.5}
              max={24}
              step={0.5}
              inputMode="decimal"
              value={other ?? String(said)}
              onChange={(event) => setOther(event.target.value)}
              aria-label={t('dayLog.total')}
              className="mt-2 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-[15px] tabular-nums text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
            />
          )}
        </fieldset>
        {recorded > 0 && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('dayLog.alreadyRecorded', { hours: recorded })}</p>}
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <Button type="submit" size="touch" fullWidth loading={saving} className="mt-4">
          {t('dayLog.save')}
        </Button>
      </form>
    </Panel>
  );
};

export default DayLogCard;
