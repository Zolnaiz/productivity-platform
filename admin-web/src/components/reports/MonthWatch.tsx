/**
 * «Анхаарах 3 зүйл» on the monthly report: what the month's records point at (monthHead.ts watchItems), each with
 * where it is dealt with. Weekly check-ins are asked for from here (checkinService.remind), at most once a day.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiErrorMessage } from '../../i18n/apiError';
import { checkinService } from '../../services/checkin.service';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import Button from '../common/Button';
import { buttonClass } from '../common/buttonStyles';
import Panel from '../common/Panel';
import type { WatchItem } from './monthHead';

const LINKS = {
  late: { to: '/tasks?show=late', label: 'monthHead.seeWork' },
  areas: { to: '/fives?show=below', label: 'monthHead.seeAreas' },
  onTime: { to: '/tasks', label: 'monthHead.seeWork' },
};

const MonthWatch: React.FC<{ items: WatchItem[]; canRemind: boolean; className?: string }> = ({ items, canRemind, className }) => {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // What was said about one month's reminder is not about the next month chosen.
  useEffect(() => setSaid(null), [items]);

  const remind = async (week: string) => {
    setSending(true);
    try {
      const { reminded } = await checkinService.remind(week);
      setSaid(t('monthHead.reminded', { count: reminded }));
    } catch (failure) {
      setSaid(apiErrorMessage(failure, t));
    } finally {
      setSending(false);
    }
  };

  const wordsOf = (item: WatchItem): { title: string; detail: string } => {
    switch (item.kind) {
      case 'late': {
        const moved = item.before === null || item.before === item.count ? 'late' : item.count > item.before ? 'lateUp' : 'lateDown';
        return {
          title: t(`monthHead.watch.${moved}`, { count: item.count, before: item.before }),
          detail: item.names.length ? t('monthHead.watch.held', { count: item.held, names: item.names.join(', ') }) : t('monthHead.watch.heldByNobody'),
        };
      }
      case 'areas':
        return {
          title: t('monthHead.watch.areas', { count: item.count, standard: AUDIT_PASSING_SCORE, codes: item.codes.join(', ') }),
          detail: item.fell ? t('monthHead.watch.fell', item.fell) : t('monthHead.watch.notFell'),
        };
      case 'checkins':
        return {
          title: t('monthHead.watch.checkins', { count: item.count, week: item.week }),
          detail: item.units.map(({ name, count }) => `${name ?? t('monthlyReport.departmentUnassigned')} ${count}`).join(', '),
        };
      case 'onTime':
        return { title: t('monthHead.watch.onTime', { value: item.value, before: item.before }), detail: t('monthHead.watch.onTimeHint') };
    }
  };

  return (
    <Panel id="month-watch" title={t('monthHead.watchTitle')} className={className} data-testid="month-watch">
      {items.length === 0 ? (
        <p className="px-5 pb-5 text-[15px] text-gray-600 dark:text-gray-400">{t('monthHead.nothingToWatch')}</p>
      ) : (
        <ol>
          {items.map((item, index) => {
            const { title, detail } = wordsOf(item);
            return (
              <li key={item.kind} className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-gray-200 px-5 py-3.5 dark:border-gray-700">
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-red-50 text-sm font-bold text-red-800 dark:bg-red-950/50 dark:text-red-200">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-[1_1_240px]">
                  <p className="text-base font-semibold text-gray-900 dark:text-white">{title}</p>
                  <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">{detail}</p>
                </div>
                {item.kind === 'checkins' ? (
                  canRemind && (
                    <Button type="button" variant="outline" size="touch" className="no-print" disabled={sending || said !== null} onClick={() => void remind(item.week)}>
                      {t('monthHead.remind')}
                    </Button>
                  )
                ) : (
                  <Link to={LINKS[item.kind].to} className={buttonClass({ variant: 'outline', size: 'touch', className: 'no-print' })}>
                    {t(LINKS[item.kind].label)}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {said && (
        <p role="status" className="px-5 pb-4 text-sm text-gray-700 dark:text-gray-300">
          {said}
        </p>
      )}
    </Panel>
  );
};

export default MonthWatch;
