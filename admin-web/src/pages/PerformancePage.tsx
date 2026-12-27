/**
 * /performance - one person's performance for one period (PLAN_V2 M6): their KPIs with actuals (counted from the
 * records where the KPI says so, typed otherwise), achievement and the weighted score with the rating it suggests;
 * the review at its current step (self → manager → HR → approved) with the form for whoever acts now; the 360°
 * feedback as this viewer may read it; and, once approved, the person's acknowledgement, comment or objection.
 *
 * A manager (people:update) picks anybody, adds and verifies KPIs and writes the manager step; HR (org:update)
 * approves; everybody may write a 360° answer about a colleague. The server decides all of it (performance.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import Input from '../components/common/Input';
import Textarea from '../components/common/Textarea';
import { useAuth } from '../contexts/AuthContext';
import { useOneSend } from '../hooks/useOneSend';
import { apiErrorMessage } from '../i18n/apiError';
import { peopleService } from '../services/people.service';
import { FeedbackView, Kpi, performanceService, Review, Scorecard } from '../services/performance.service';
import { memberName, TeamUser } from '../types/people.types';
import { dayOfStamp, localDay } from '../utils/localDay';

const RATINGS = [5, 4, 3, 2, 1];
const emptyKpi = { title: '', method: 'higher', source: 'manual', target: '', weight: '20', unit: '' };

const PerformancePage: React.FC = () => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const isManager = hasPermission('people:update');
  const isHr = hasPermission('org:update');
  const [period, setPeriod] = useState(localDay().slice(0, 7));
  const [personId, setPersonId] = useState<string>(user?.id ?? '');
  const [members, setMembers] = useState<TeamUser[]>([]);
  const [data, setData] = useState<{ review: Review; scorecard: Scorecard; feedback: FeedbackView } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<{ rating: string; note: string; strengths: string; improvements: string; goals: string }>({ rating: '', note: '', strengths: '', improvements: '', goals: '' });
  const [kpiDraft, setKpiDraft] = useState(emptyKpi);
  const [ack, setAck] = useState({ comment: '', disputed: false });
  const [feedbackTo, setFeedbackTo] = useState({ userId: '', strengths: '', improvements: '' });
  const [notice, setNotice] = useState<string | null>(null);

  const { sending, sendOnce } = useOneSend();
  /** The step the form is filled in for: whose review, which period, which stage. */
  const stepFor = useRef('');

  /** The latest question asked: a slow answer about one person must not land under another's name. */
  const asked = useRef(0);

  const load = useCallback(
    () => {
      const mine = ++asked.current;
      return performanceService
        .review(period, personId && personId !== user?.id ? personId : undefined)
        .then((loaded) => {
          if (mine !== asked.current) return;
          setData(loaded);
          // Read again after every change on the page: verifying a KPI must not clear a review half written.
          const step = `${loaded.review.userId}|${loaded.review.period}|${loaded.review.stage}`;
          if (stepFor.current === step) return;
          stepFor.current = step;
          setStep({ rating: '', note: '', strengths: loaded.review.strengths ?? '', improvements: loaded.review.improvements ?? '', goals: loaded.review.goals ?? '' });
        })
        .catch((failure) => {
          if (mine === asked.current) setError(apiErrorMessage(failure, t));
        });
    },
    [period, personId, user?.id, t],
  );
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    peopleService.getMembers().then((rows) => setMembers(rows.filter((m) => m.isActive !== false))).catch(() => undefined);
  }, []);

  const nameOf = (id?: string | null) => {
    const member = members.find((candidate) => candidate.id === id);
    return member ? memberName(member) : '-';
  };

  /** False when the server said no: a form then keeps what was typed. */
  const run = async (action: () => Promise<unknown>, said?: string): Promise<boolean> => {
    setError(null);
    setNotice(null);
    try {
      await action();
      await load();
      if (said) setNotice(said);
      return true;
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
      return false;
    }
  };

  const review = data?.review;
  const card = data?.scorecard;
  const isSelf = personId === user?.id;
  const actsNow =
    review &&
    ((review.stage === 'self' && isSelf) || (review.stage === 'manager' && isManager && !isSelf) || (review.stage === 'hr' && isHr && !isSelf));

  const kpiLine = (kpi: Kpi) => (
    <tr key={kpi.id} className="border-b border-gray-100 dark:border-gray-800">
      <td className="px-2 py-1.5">
        <div className="font-medium text-gray-900 dark:text-white">{kpi.title}</div>
        <div className="text-xs text-gray-600 dark:text-gray-400">
          {t(`performance.method.${kpi.method}`)} · {t(`performance.source.${kpi.source}`)}
          {kpi.verifiedBy && <> · {t('performance.verified')}</>}
        </div>
      </td>
      <td className="px-2 py-1.5 tabular-nums">{kpi.target ?? (kpi.method === 'range' ? `${kpi.rangeMin}–${kpi.rangeMax}` : '-')}</td>
      <td className="px-2 py-1.5 tabular-nums">
        {kpi.source === 'manual' && kpi.method !== 'milestone' && (isSelf || isManager) && review?.stage !== 'approved' ? (
          <input
            type="number"
            className="w-24 rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
            aria-label={t('performance.actualFor', { title: kpi.title })}
            defaultValue={kpi.actual ?? ''}
            onBlur={(event) => {
              const value = event.target.value === '' ? null : Number(event.target.value);
              if (value !== kpi.actual) run(() => performanceService.updateKpi(kpi.id, { actual: value }));
            }}
          />
        ) : (
          kpi.actual ?? '-'
        )}
        {kpi.unit && <span className="ml-1 text-xs text-gray-600 dark:text-gray-400">{kpi.unit}</span>}
      </td>
      <td className="px-2 py-1.5 tabular-nums">{kpi.weight}%</td>
      <td className="px-2 py-1.5 tabular-nums font-medium">{kpi.achievement === null ? '-' : `${kpi.achievement}%`}</td>
      <td className="px-2 py-1.5">
        {isManager && !isSelf && !kpi.verifiedBy && (
          <button type="button" className="text-xs text-blue-700 hover:underline dark:text-blue-300" onClick={() => run(() => performanceService.updateKpi(kpi.id, { verified: true }))}>
            {t('performance.verify')}
          </button>
        )}
      </td>
    </tr>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('performance.title')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-400">{t('performance.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm text-gray-700 dark:text-gray-300">
            {t('performance.period')}
            <input type="month" className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} />
          </label>
          {isManager && (
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('performance.person')}
              <select className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={personId} onChange={(e) => setPersonId(e.target.value)}>
                {members.map((member) => <option key={member.id} value={member.id}>{memberName(member)}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>

      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-200">{notice}</div>}

      <Card title={t('performance.kpis')} loading={!data && !error}>
        {card && (
          <>
            <p className="mb-3 text-sm text-gray-700 dark:text-gray-300" data-testid="period-score">
              {card.score === null ? t('performance.noScore') : t('performance.score', { score: card.score, rating: t(`performance.rating.${card.suggestedRating}`) })}
              {card.kpis.length > 0 && !card.weightsComplete && <span className="ml-2 text-amber-700 dark:text-amber-400">{t('performance.weightsNot100')}</span>}
            </p>
            {/* relative: holds the hidden (sr-only) column heading inside the scroller; on a phone it widened the page. */}
            <div className="relative overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase text-gray-600 dark:text-gray-400">
                  <tr>{(['kpi', 'target', 'actual', 'weight', 'achievement', ''] as const).map((key) => <th key={key} className="px-2 py-1 font-medium">{key ? t(`performance.columns.${key}`) : <span className="sr-only">{t('expenses.actions')}</span>}</th>)}</tr>
                </thead>
                <tbody>{card.kpis.map(kpiLine)}</tbody>
              </table>
              {!card.kpis.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('performance.noKpis')}</p>}
            </div>
          </>
        )}
        {isManager && !isSelf && (
          <form
            className="mt-4 grid gap-2 sm:grid-cols-3"
            aria-label={t('performance.addKpi')}
            onSubmit={(event) => {
              event.preventDefault();
              void sendOnce(async () => {
                const added = await run(
                  () => performanceService.addKpi(personId, { ...kpiDraft, period, target: kpiDraft.target === '' ? null : Number(kpiDraft.target), weight: Number(kpiDraft.weight) }),
                  t('performance.kpiAdded'),
                );
                if (added) setKpiDraft(emptyKpi);
              });
            }}
          >
            <Input label={t('performance.kpiTitle')} value={kpiDraft.title} onChange={(e) => setKpiDraft({ ...kpiDraft, title: e.target.value })} />
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('performance.methodLabel')}
              <select className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={kpiDraft.method} onChange={(e) => setKpiDraft({ ...kpiDraft, method: e.target.value })}>
                {['higher', 'lower', 'rating'].map((method) => <option key={method} value={method}>{t(`performance.method.${method}`)}</option>)}
              </select>
            </label>
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('performance.sourceLabel')}
              <select className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={kpiDraft.source} onChange={(e) => setKpiDraft({ ...kpiDraft, source: e.target.value })}>
                {['manual', 'k1_on_time', 'tasks_done', 'audit_score'].map((source) => <option key={source} value={source}>{t(`performance.source.${source}`)}</option>)}
              </select>
            </label>
            <Input label={t('performance.columns.target')} type="number" value={kpiDraft.target} onChange={(e) => setKpiDraft({ ...kpiDraft, target: e.target.value })} />
            <Input label={t('performance.columns.weight')} type="number" value={kpiDraft.weight} onChange={(e) => setKpiDraft({ ...kpiDraft, weight: e.target.value })} />
            <div className="flex items-end"><Button type="submit" loading={sending} disabled={!kpiDraft.title.trim()}>{t('performance.addKpi')}</Button></div>
          </form>
        )}
      </Card>

      {review && (
        <Card title={t('performance.review')} subtitle={t(`performance.stage.${review.stage}`)}>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {review.selfRating && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.selfRating')}</dt><dd>{t(`performance.rating.${review.selfRating}`)} — {review.selfNote}</dd></div>}
            {review.managerRating && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.managerRating')}</dt><dd>{t(`performance.rating.${review.managerRating}`)} — {review.managerNote}</dd></div>}
            {review.strengths && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.strengths')}</dt><dd>{review.strengths}</dd></div>}
            {review.improvements && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.improvements')}</dt><dd>{review.improvements}</dd></div>}
            {review.goals && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.goals')}</dt><dd>{review.goals}</dd></div>}
            {review.finalRating && <div><dt className="text-gray-600 dark:text-gray-400">{t('performance.finalRating')}</dt><dd className="font-semibold">{t(`performance.rating.${review.finalRating}`)}</dd></div>}
          </dl>

          {actsNow && (
            <form
              className="mt-4 space-y-2"
              aria-label={t('performance.writeStep')}
              onSubmit={(event) => {
                event.preventDefault();
                void sendOnce(() => run(() => performanceService.writeReview(personId, period, { ...step, rating: step.rating ? Number(step.rating) : undefined, submit: true }), t('performance.sent')));
              }}
            >
              <label className="block text-sm text-gray-700 dark:text-gray-300">
                {review.stage === 'hr' ? t('performance.finalRating') : t('performance.ratingLabel')}
                <select className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={step.rating} onChange={(e) => setStep({ ...step, rating: e.target.value })}>
                  <option value="">{review.stage === 'hr' ? t('performance.keepManagerRating') : t('performance.chooseRating')}</option>
                  {RATINGS.map((rating) => <option key={rating} value={rating}>{t(`performance.rating.${rating}`)}</option>)}
                </select>
              </label>
              <Textarea label={t('performance.note')} rows={2} value={step.note} onChange={(e) => setStep({ ...step, note: e.target.value })} />
              {review.stage === 'manager' && (
                <>
                  <Textarea label={t('performance.strengths')} rows={2} value={step.strengths} onChange={(e) => setStep({ ...step, strengths: e.target.value })} />
                  <Textarea label={t('performance.improvements')} rows={2} value={step.improvements} onChange={(e) => setStep({ ...step, improvements: e.target.value })} />
                  <Textarea label={t('performance.goals')} rows={2} value={step.goals} onChange={(e) => setStep({ ...step, goals: e.target.value })} />
                </>
              )}
              <Button type="submit" loading={sending}>{review.stage === 'hr' ? t('performance.approve') : t('performance.submit')}</Button>
            </form>
          )}

          {review.stage === 'approved' && isSelf && !review.acknowledgedAt && (
            <form className="mt-4 space-y-2" onSubmit={(event) => { event.preventDefault(); void sendOnce(() => run(() => performanceService.acknowledge(period, ack.comment, ack.disputed), t('performance.acknowledged'))); }}>
              <Textarea label={t('performance.comment')} rows={2} value={ack.comment} onChange={(e) => setAck({ ...ack, comment: e.target.value })} />
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={ack.disputed} onChange={(e) => setAck({ ...ack, disputed: e.target.checked })} /> {t('performance.dispute')}
              </label>
              <Button type="submit" loading={sending}>{t('performance.acknowledge')}</Button>
            </form>
          )}
          {review.acknowledgedAt && (
            <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">
              {t('performance.readOn', { date: dayOfStamp(review.acknowledgedAt) })}
              {review.disputed && <strong className="ml-2 text-amber-700 dark:text-amber-400">{t('performance.disputed')}</strong>}
              {review.employeeComment && <> — “{review.employeeComment}”</>}
            </p>
          )}
        </Card>
      )}

      {data && (
        <Card title={t('performance.feedback360')}>
          <ul className="space-y-2 text-sm">
            {[...data.feedback.manager, ...data.feedback.peers].map((row, index) => (
              <li key={index} className="rounded-lg border border-gray-200 p-2 dark:border-gray-700">
                {row.strengths && <div><span className="text-gray-600 dark:text-gray-400">{t('performance.strengths')}: </span>{row.strengths}</div>}
                {row.improvements && <div><span className="text-gray-600 dark:text-gray-400">{t('performance.improvements')}: </span>{row.improvements}</div>}
              </li>
            ))}
          </ul>
          {data.feedback.peersWaiting > 0 && <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('performance.peersWaiting', { count: data.feedback.peersWaiting })}</p>}

          <form
            className="mt-4 grid gap-2 sm:grid-cols-3"
            aria-label={t('performance.give360')}
            onSubmit={(event) => {
              event.preventDefault();
              void sendOnce(async () => {
                const given = await run(() => performanceService.giveFeedback(feedbackTo.userId, period, feedbackTo.strengths, feedbackTo.improvements), t('performance.feedbackSaved'));
                if (given) setFeedbackTo({ userId: '', strengths: '', improvements: '' });
              });
            }}
          >
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('performance.about')}
              <select className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800" value={feedbackTo.userId} onChange={(e) => setFeedbackTo({ ...feedbackTo, userId: e.target.value })}>
                <option value="">{t('performance.choosePerson')}</option>
                {members.filter((m) => m.id !== user?.id).map((member) => <option key={member.id} value={member.id}>{nameOf(member.id)}</option>)}
              </select>
            </label>
            <Input label={t('performance.strengths')} value={feedbackTo.strengths} onChange={(e) => setFeedbackTo({ ...feedbackTo, strengths: e.target.value })} />
            <Input label={t('performance.improvements')} value={feedbackTo.improvements} onChange={(e) => setFeedbackTo({ ...feedbackTo, improvements: e.target.value })} />
            <div><Button type="submit" loading={sending} disabled={!feedbackTo.userId || (!feedbackTo.strengths.trim() && !feedbackTo.improvements.trim())}>{t('performance.give360')}</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
};

export default PerformancePage;
