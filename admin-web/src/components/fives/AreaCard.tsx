/**
 * One 5S area on the areas page (AreaCards): how it stands against the standard, how it got there, whose it is, when
 * it is checked next, and the one thing to do about it (areas.ts nextStepOf). Its name opens the area's own page.
 */
import React from 'react';
import { ArrowDown, ArrowUp, Tag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { buttonClass } from '../common/buttonStyles';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { dueInWords } from '../widgets/myDay';
import { AreaCardData, areaName, nextStepOf } from './areas';
import ScoreLine from './ScoreLine';
import { checkPath, zonePath } from './zoneLink';

interface AreaCardProps {
  card: AreaCardData;
  /** The plan it is on, named where the organization has more than one. */
  place?: string;
  canCheck: boolean;
  today: string;
}

const AreaCard: React.FC<AreaCardProps> = ({ card, place, canCheck, today }) => {
  const { t } = useTranslation();
  const { planId, zone, score, change, below, redTags, due, isDue } = card;
  const step = nextStepOf(card, canCheck);
  const to = { check: checkPath(planId, zone.id), fix: `/tasks/${card.fixId}`, open: zonePath(planId, zone.id) }[step];
  const late = Boolean(due) && due < today;

  return (
    <li
      data-testid="area-card"
      className="flex flex-col rounded-xl border border-gray-200 bg-white px-[18px] pb-[18px] pt-4 dark:border-gray-700 dark:bg-gray-800"
    >
      <div className="flex min-h-[26px] items-start justify-between gap-2">
        <h2 className="min-w-0 break-words text-base font-semibold text-gray-900 dark:text-white">
          <Link to={zonePath(planId, zone.id)} className="hover:underline">
            {areaName(card)}
          </Link>
        </h2>
        {redTags > 0 && (
          <span
            role="img"
            aria-label={t('areas.redTags', { count: redTags })}
            title={t('areas.redTags', { count: redTags })}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-800 dark:bg-red-950/50 dark:text-red-200"
          >
            <Tag className="h-[15px] w-[15px]" aria-hidden="true" />
            {redTags}
          </span>
        )}
      </div>
      {place && <p className="text-[13px] text-gray-600 dark:text-gray-400">{place}</p>}

      <div className="mt-1.5 flex items-baseline gap-2.5">
        <span className={`text-[32px] font-semibold leading-[1.15] tabular-nums ${below ? 'text-red-700 dark:text-red-300' : 'text-gray-900 dark:text-white'}`}>
          {score === undefined ? '–' : `${Math.round(score)}%`}
        </span>
        {change !== undefined && (
          <span
            role="img"
            aria-label={t(change > 0 ? 'areas.up' : 'areas.down', { points: Math.abs(change) })}
            title={t(change > 0 ? 'areas.up' : 'areas.down', { points: Math.abs(change) })}
            className={`inline-flex items-center gap-0.5 text-sm font-semibold ${change > 0 ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-300'}`}
          >
            {change > 0 ? <ArrowUp className="h-4 w-4" aria-hidden="true" /> : <ArrowDown className="h-4 w-4" aria-hidden="true" />}
            {Math.abs(change)}
          </span>
        )}
        {(below || score === undefined) && (
          <span className={`ml-auto whitespace-nowrap text-[13px] font-medium ${below ? 'text-red-800 dark:text-red-300' : 'text-gray-600 dark:text-gray-400'}`}>
            {below ? t('areas.belowMark', { standard: AUDIT_PASSING_SCORE }) : t('areas.neverChecked')}
          </span>
        )}
      </div>
      <div className="mb-2 mt-1.5">
        <ScoreLine checks={card.checks} below={below} />
      </div>

      <p className={`text-sm ${zone.ownerName ? 'text-gray-700 dark:text-gray-300' : 'text-amber-800 dark:text-amber-300'}`}>{zone.ownerName || t('areas.noOwner')}</p>
      <p className="mb-3.5 mt-0.5 text-sm text-gray-600 dark:text-gray-400">
        {t('areas.nextCheck')}{' '}
        <strong
          className={`font-semibold ${late ? 'text-red-700 dark:text-red-300' : isDue ? 'text-amber-800 dark:text-amber-300' : 'text-gray-700 dark:text-gray-200'}`}
        >
          {dueInWords(due, today, t) || t('areas.today')}
        </strong>
      </p>
      {/* The area's name is read out with the button: "Check" alone, eight times over, says nothing. */}
      <Link
        to={to}
        data-testid={`area-${step}`}
        aria-label={`${t(`areas.step.${step}`)}: ${areaName(card)}`}
        className={buttonClass({ size: 'touch', fullWidth: true, variant: step === 'check' && isDue ? 'soft' : 'outline', className: 'mt-auto' })}
      >
        {t(`areas.step.${step}`)}
      </Link>
    </li>
  );
};

export default AreaCard;
