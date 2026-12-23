/**
 * "Энэ долоо хоног", under the day's log: my recorded hours since Monday against my weekly capacity, and whether this
 * week's check-in is written. Both from useHomeDay; a part whose records could not be read is left out.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { mondayOf } from '../../services/checkin.service';
import { localDay } from '../../utils/localDay';
import Panel from '../common/Panel';
import { WEEKLY_CAPACITY_HOURS } from '../workload/workload';
import { hoursBetween } from './myDay';
import type { HomeDay } from './useHomeDay';

const WeekCard: React.FC<{ day: HomeDay }> = ({ day }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { workLogs, timeEntries, cards, checkin } = day;
  if (!user?.id || !workLogs || !timeEntries) return null;

  const today = localDay();
  const hours = hoursBetween(workLogs, timeEntries, user.id, mondayOf(today), today);
  const capacity = cards?.find((card) => card.userId === user.id)?.workload?.capacity ?? WEEKLY_CAPACITY_HOURS;

  return (
    <Panel id="my-week" title={t('weekCard.title')} padded data-testid="my-week">
      <div className="flex justify-between text-[15px] text-gray-900 dark:text-white">
        <span>{t('weekCard.hours')}</span>
        <strong className="tabular-nums">
          {hours} / {capacity}
        </strong>
      </div>
      <div className="mt-2 h-2 rounded bg-gray-200 dark:bg-gray-700" aria-hidden="true">
        <div className="h-2 rounded bg-blue-600" style={{ width: `${capacity > 0 ? Math.min((hours / capacity) * 100, 100) : 0}%` }} />
      </div>
      {checkin !== undefined && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-[15px] text-gray-900 dark:text-white">
          <span>{t('weekCard.checkin')}</span>
          <Link to="/weekly" className="inline-flex min-h-[44px] items-center font-medium text-blue-700 hover:underline dark:text-blue-300">
            {t(checkin ? 'weekCard.written' : 'weekCard.write')}
          </Link>
        </div>
      )}
    </Panel>
  );
};

export default WeekCard;
