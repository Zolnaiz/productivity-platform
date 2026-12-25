/**
 * The 5S areas as cards, worst first (FiveSPage): the pills that narrow them, what the lines on them mean, and a card
 * for each (AreaCard). The rules of order and count are areas.ts; the chosen pill is in the page's address, so the
 * home page's "below the standard" opens exactly those.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FiveSLayoutPlan } from '../../types/fiveS.types';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { Pill, PillRow, PillSelect } from '../common/Pills';
import AreaCard from './AreaCard';
import { AREA_FILTERS, AreaCardData, AreaFilter, cardsFor, CHECKS_SHOWN } from './areas';

/** How many cards stand before "the rest" is asked for: three screens of them, on a wide one. */
const FIRST_CARDS = 24;

interface AreaCardsProps {
  cards: AreaCardData[];
  plans: FiveSLayoutPlan[];
  filter: AreaFilter | null;
  onFilter: (filter: AreaFilter | null) => void;
  canCheck: boolean;
  today: string;
}

const planName = (plan: FiveSLayoutPlan) => [plan.site, plan.floor].filter(Boolean).join(', ') || plan.name;

const AreaCards: React.FC<AreaCardsProps> = ({ cards, plans, filter, onFilter, canCheck, today }) => {
  const { t } = useTranslation();
  const [planId, setPlanId] = useState('');
  const [all, setAll] = useState(false);
  const several = plans.length > 1;
  const here = planId ? cards.filter((card) => card.planId === planId) : cards;
  const shown = cardsFor(here, filter);
  const placeOf = new Map(plans.map((plan) => [plan.id, planName(plan)]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PillRow label={t('areas.filter.label')}>
          <Pill chosen={!filter} onClick={() => onFilter(null)}>
            {t('areas.filter.all', { number: here.length })}
          </Pill>
          {AREA_FILTERS.map((key) => (
            <Pill key={key} chosen={filter === key} onClick={() => onFilter(filter === key ? null : key)}>
              {t(`areas.filter.${key}`, { number: cardsFor(here, key).length })}
            </Pill>
          ))}
          {several && (
            <PillSelect label={t('areas.filter.place')} value={planId} onChange={setPlanId}>
              <option value="">{t('areas.filter.anyPlace')}</option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {planName(plan)}
                </option>
              ))}
            </PillSelect>
          )}
        </PillRow>
        <span className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
          <svg aria-hidden="true" width="28" height="8" viewBox="0 0 28 8" className="stroke-gray-500 dark:stroke-gray-400">
            <line x1="0" x2="28" y1="4" y2="4" strokeWidth="1.5" strokeDasharray="4 4" />
          </svg>
          {t('areas.legend', { standard: AUDIT_PASSING_SCORE, checks: CHECKS_SHOWN })}
        </span>
      </div>

      {shown.length ? (
        <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr))]" data-testid="area-cards">
          {(all ? shown : shown.slice(0, FIRST_CARDS)).map((card) => (
            <AreaCard
              key={`${card.planId}-${card.zone.id}`}
              card={card}
              place={several && !planId ? placeOf.get(card.planId) : undefined}
              canCheck={canCheck}
              today={today}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-gray-200 bg-white p-5 text-[15px] text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
          {t('areas.noneShown')}{' '}
          <button
            type="button"
            className="font-medium text-blue-700 hover:underline dark:text-blue-300"
            onClick={() => {
              setPlanId('');
              onFilter(null);
            }}
          >
            {t('areas.showAll')}
          </button>
        </p>
      )}
      {!all && shown.length > FIRST_CARDS && (
        <button
          type="button"
          className="min-h-[44px] w-full rounded-lg text-[15px] font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-gray-800"
          onClick={() => setAll(true)}
        >
          {t('areas.rest', { number: shown.length - FIRST_CARDS })}
        </button>
      )}
    </div>
  );
};

export default AreaCards;
