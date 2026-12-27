/**
 * /development - a person's growth (PLAN_V2 M8):
 *   Plan     the individual development plan: goals that close skill gaps, how they are learnt against the 70-20-10
 *            mix, goals suggested from the gaps with one click to add, and each goal moved along to done; a manager
 *            verifies a done goal (a formal one then earns credits).
 *   Credits  the balance (available, earned, used, expired), the ledger line by line, and a request to spend on
 *            development - decided through the approval matrix. An administrator runs the month's awards and may
 *            reverse a line (by its opposite).
 * A manager (people:update) may look at anybody's; everything is decided by the server (development.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import Input from '../components/common/Input';
import { useAuth } from '../contexts/AuthContext';
import { useOneSend } from '../hooks/useOneSend';
import { apiErrorMessage } from '../i18n/apiError';
import { Credits, developmentService, Goal, LearningKind, Plan } from '../services/development.service';
import { peopleService } from '../services/people.service';
import { memberName, TeamUser } from '../types/people.types';
import { localDay } from '../utils/localDay';

const KINDS: LearningKind[] = ['experience', 'social', 'formal'];
const kindTone: Record<LearningKind, string> = { experience: 'bg-emerald-500', social: 'bg-sky-500', formal: 'bg-indigo-500' };

const DevelopmentPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const isManager = hasPermission('people:update');
  const isAdmin = hasPermission('org:update');
  const [personId, setPersonId] = useState(user?.id ?? '');
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [credits, setCredits] = useState<Credits | null>(null);
  const [spend, setSpend] = useState({ title: '', amount: '', reason: '' });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const other = personId && personId !== user?.id ? personId : undefined;

  /** The latest question asked: a slow answer about one person must not land under another's name. */
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    const latest = () => mine === asked.current;
    developmentService
      .plan(other)
      .then((value) => latest() && setPlan(value))
      .catch((failure) => latest() && setError(apiErrorMessage(failure, t)));
    developmentService.credits(other).then((value) => latest() && setCredits(value)).catch(() => undefined);
  }, [other, t]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (isManager) peopleService.getMembers().then((rows) => setMembers(rows.filter((m) => m.isActive !== false))).catch(() => undefined);
  }, [isManager]);

  const { sending, sendOnce } = useOneSend();

  /** False when the server said no: a form then keeps what was typed. */
  const run = async (action: () => Promise<unknown>, said?: string): Promise<boolean> => {
    setError(null);
    setNotice(null);
    try {
      await action();
      load();
      if (said) setNotice(said);
      return true;
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
      return false;
    }
  };

  const goalRow = (goal: Goal) => (
    <li key={goal.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700" data-testid={`goal-${goal.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-gray-900 dark:text-white">
          {goal.skill} {goal.currentLevel} → {goal.targetLevel}
          <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-800 dark:bg-gray-800 dark:text-gray-200">{t(`development.kind.${goal.kind}`)}</span>
        </span>
        <select
          className="rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
          aria-label={t('development.statusFor', { skill: goal.skill })}
          value={goal.status}
          onChange={(e) => run(() => developmentService.updateGoal(goal.id, { status: e.target.value }))}
        >
          {(['planned', 'in_progress', 'done'] as const).map((status) => <option key={status} value={status}>{t(`development.status.${status}`)}</option>)}
        </select>
      </div>
      {goal.action && <p className="mt-1 text-gray-700 dark:text-gray-300">{goal.action}</p>}
      {goal.status === 'done' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {goal.verifiedBy ? (
            <span className="text-green-700 dark:text-green-400">{t('development.verified')}</span>
          ) : (
            isManager && other && <Button type="button" size="sm" variant="outline" onClick={() => run(() => developmentService.updateGoal(goal.id, { verified: true }), t('development.verifiedNow'))}>{t('development.verify')}</Button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('development.title')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-400">{t('development.subtitle')}</p>
        </div>
        {isManager && (
          <label className="text-sm text-gray-700 dark:text-gray-300">
            {t('performance.person')}
            <select className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={personId} onChange={(e) => setPersonId(e.target.value)}>
              {members.map((member) => <option key={member.id} value={member.id}>{memberName(member)}</option>)}
            </select>
          </label>
        )}
      </div>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-200">{notice}</div>}

      <Card title={t('development.plan')} subtitle={t('development.planHint')} loading={!plan && !error}>
        {plan && (
          <>
            <div className="mb-4" aria-label={t('development.mix')}>
              <div className="flex h-3 overflow-hidden rounded bg-gray-100 dark:bg-gray-800" aria-hidden="true">
                {KINDS.map((kind) => <span key={kind} className={kindTone[kind]} style={{ width: `${plan.mix[kind]}%` }} />)}
              </div>
              <p className="mt-1 text-xs text-gray-700 dark:text-gray-300" data-testid="learning-mix">
                {KINDS.map((kind) => t('development.mixPart', { kind: t(`development.kind.${kind}`), now: plan.mix[kind], aim: plan.targetMix[kind] })).join(' · ')}
              </p>
            </div>
            <ul className="space-y-2">{plan.goals.map(goalRow)}</ul>
            {!plan.goals.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('development.noGoals')}</p>}
            {plan.suggestions.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('development.suggested')}</h3>
                <ul className="mt-1 space-y-1 text-sm">
                  {plan.suggestions.map((s) => (
                    <li key={`${s.skill}-${s.kind}`} className="flex items-center justify-between gap-2">
                      <span className="text-gray-800 dark:text-gray-200">{s.skill} {s.currentLevel} → {s.targetLevel} · {t(`development.kind.${s.kind}`)}</span>
                      <Button type="button" size="sm" variant="outline" onClick={() => run(() => developmentService.addGoal({ ...s, userId: other }), t('development.added'))}>
                        {t('development.add')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Card>

      <Card title={t('development.credits')} subtitle={t('development.creditsHint')} loading={!credits && !error}>
        {credits && (
          <>
            <div className="grid gap-3 text-sm sm:grid-cols-4" data-testid="credit-balance">
              {(['available', 'earned', 'used', 'expired'] as const).map((key) => (
                <div key={key}>
                  <div className="text-gray-600 dark:text-gray-400">{t(`development.balance.${key}`)}</div>
                  <div className={`tabular-nums ${key === 'available' ? 'text-xl font-semibold' : 'font-medium'}`}>{credits.balance[key]}</div>
                </div>
              ))}
            </div>
            <ul className="mt-4 divide-y divide-gray-100 text-sm dark:divide-gray-800">
              {credits.lines.map((line) => (
                <li key={line.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>
                    <span className="text-gray-600 dark:text-gray-400">{line.on}</span>{' '}
                    {t(`development.reason.${line.reason}`)}
                    {line.note && <span className="text-gray-600 dark:text-gray-400"> · {line.note}</span>}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className={`tabular-nums font-medium ${line.amount < 0 ? 'text-red-700 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>{line.amount > 0 ? `+${line.amount}` : line.amount}</span>
                    {isAdmin && line.reason !== 'reversal' && (
                      <button type="button" className="text-xs text-gray-600 hover:underline dark:text-gray-400" aria-label={t('development.reverseFor', { on: line.on })} onClick={() => run(() => developmentService.reverse(line.id))}>
                        {t('development.reverse')}
                      </button>
                    )}
                  </span>
                </li>
              ))}
              {!credits.lines.length && <li className="py-1.5 text-gray-600 dark:text-gray-400">{t('development.noLines')}</li>}
            </ul>
            {!other && (
              <form
                className="mt-4 flex flex-wrap items-end gap-2"
                aria-label={t('development.spend')}
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendOnce(async () => {
                    const sent = await run(() => developmentService.spend(spend.title, Number(spend.amount), spend.reason), t('development.spendSent'));
                    if (sent) setSpend({ title: '', amount: '', reason: '' });
                  });
                }}
              >
                <Input label={t('development.spendOn')} value={spend.title} onChange={(e) => setSpend({ ...spend, title: e.target.value })} />
                <Input label={t('development.amount')} type="number" min={1} value={spend.amount} onChange={(e) => setSpend({ ...spend, amount: e.target.value })} />
                <Button type="submit" loading={sending} disabled={!spend.title.trim() || !(Number(spend.amount) > 0)}>{t('development.spend')}</Button>
              </form>
            )}
            {isAdmin && (
              <Button type="button" variant="outline" className="mt-3" onClick={() => run(async () => {
                const result = await developmentService.awardNow(localDay().slice(0, 7));
                setNotice(t('development.awarded', { count: result.awarded }));
              })}>
                {t('development.awardNow')}
              </Button>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

export default DevelopmentPage;
