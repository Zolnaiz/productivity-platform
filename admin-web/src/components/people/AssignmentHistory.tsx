/**
 * Where a person has worked (PLAN_V2 M1, M13): their positions, departments and teams with the dates each began and
 * ended, newest first, and why each changed (a move on the map, a promotion, an edit). Shown in the person's window
 * on the organisation map, to the person and to whoever manages people - the server refuses everybody else
 * (GET /people/:id/history, backend operations/assignment-history.ts).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AssignmentPeriod, PersonHistory, orgService } from '../../services/org.service';

interface Props {
  userId: string;
  nameOf: (userId: string) => string;
}

const FIELDS = ['position', 'department', 'team'] as const;

const AssignmentHistory = ({ userId, nameOf }: Props) => {
  const { t } = useTranslation();
  const [history, setHistory] = useState<PersonHistory | null>(null);

  useEffect(() => {
    let active = true;
    orgService
      .history(userId)
      .then((loaded) => active && setHistory(loaded))
      .catch(() => active && setHistory(null));
    return () => {
      active = false;
    };
  }, [userId]);

  if (!history) return null;

  const span = (period: AssignmentPeriod) =>
    period.from
      ? period.to
        ? t('org.history.between', { from: period.from, to: period.to })
        : t('org.history.since', { from: period.from })
      : t('org.history.until', { to: period.to });

  return (
    <section className="text-sm" data-testid="assignment-history">
      <h3 className="font-medium text-gray-900 dark:text-white">{t('org.history.title')}</h3>
      {history.changes === 0 ? (
        <p className="mt-1 text-gray-600 dark:text-gray-400">{t('org.history.none')}</p>
      ) : (
        <dl className="mt-2 space-y-3">
          {FIELDS.filter((field) => history.periods[field].length > 0).map((field) => (
            <div key={field}>
              <dt className="text-xs uppercase text-gray-500">{t(`org.history.field.${field}`)}</dt>
              <dd>
                <ol className="mt-1 space-y-1">
                  {history.periods[field].map((period, index) => (
                    <li key={`${field}-${index}`} className="flex flex-wrap justify-between gap-2" data-testid="history-period">
                      <span className="text-gray-900 dark:text-gray-100">{period.label ?? '-'}</span>
                      <span className="text-gray-600 dark:text-gray-400">
                        {span(period)}
                        {period.reason && period.changedBy
                          ? ` · ${t(`org.history.reason.${period.reason}`)}, ${nameOf(period.changedBy)}`
                          : ''}
                      </span>
                    </li>
                  ))}
                </ol>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
};

export default AssignmentHistory;
