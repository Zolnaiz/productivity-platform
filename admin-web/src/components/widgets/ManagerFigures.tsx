/**
 * A manager's four figures (managerDay.ts): late work, areas below the standard, work with nobody on it and requests
 * waiting. Each is a link to where it is dealt with, with one line saying where to look first. A figure whose records
 * could not be read shows a dash, never a zero.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { localDay } from '../../utils/localDay';
import { managerFigures } from './managerDay';
import type { HomeDay } from './useHomeDay';

/** The decision list's heading (DecisionList), further down the same page. */
export const DECISIONS_ID = 'decisions';

const bad = 'text-red-700 dark:text-red-300';
const waiting = 'text-amber-800 dark:text-amber-300';

const ManagerFigures: React.FC<{ day: HomeDay }> = ({ day }) => {
  const { t } = useTranslation();
  const { late, below, unassigned, requests } = managerFigures(day, localDay());

  const cards = [
    {
      key: 'late',
      to: '/tasks?show=late',
      count: late?.count,
      tone: bad,
      note: late && (late.count ? t(late.people === 0 ? 'figures.lateOnNobody' : late.few === late.count ? 'figures.lateOnAll' : 'figures.lateOn', { count: late.few, people: late.people }) : t('figures.noneLate')),
    },
    {
      key: 'below',
      to: '/fives?show=below',
      count: below?.count,
      tone: bad,
      note: below && (below.count ? below.codes.join(', ') : t('figures.noneBelow')),
    },
    {
      key: 'unassigned',
      to: '/tasks?show=unassigned',
      count: unassigned?.count,
      tone: waiting,
      note: unassigned && (unassigned.count ? t(unassigned.soon ? 'figures.soon' : 'figures.noneSoon', { count: unassigned.soon }) : t('figures.noneUnassigned')),
    },
    {
      key: 'requests',
      to: `#${DECISIONS_ID}`,
      count: requests?.count,
      tone: waiting,
      note: requests && (requests.count ? t(requests.longest ? 'figures.longest' : 'figures.today', { count: requests.longest }) : t('figures.noneWaiting')),
    },
  ];
  const box =
    'block rounded-xl border border-gray-200 bg-white px-4 py-[18px] sm:px-5 transition-colors hover:border-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:bg-gray-800';

  return (
    <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4" data-testid="organization-figures">
      {cards.map(({ key, to, count, tone, note }) => {
        const body = (
          <>
            <span className="block text-[15px] font-medium text-gray-900 dark:text-white">{t(`figures.${key}`)}</span>
            <span className={`mb-0.5 mt-1 block text-[40px] font-bold leading-[1.15] tabular-nums ${count ? tone : 'text-gray-900 dark:text-white'}`}>
              {count ?? '–'}
            </span>
            <span className="block text-sm text-gray-600 dark:text-gray-400">{note}</span>
          </>
        );
        return (
          <li key={key}>
            {/* A place on this same page is an ordinary link: the router does not scroll to one. */}
            {to.startsWith('#') ? (
              <a href={to} className={`${box} h-full`}>
                {body}
              </a>
            ) : (
              <Link to={to} className={`${box} h-full`}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default ManagerFigures;
