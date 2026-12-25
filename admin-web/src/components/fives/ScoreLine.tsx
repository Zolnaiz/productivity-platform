/**
 * An area's last checks as a line, with the standard dashed across it (AreaCard). One step is one check, whatever the
 * days between them, and the last check always stands at the right edge, so cards beside each other can be compared.
 * The number itself is on the card; hovering a point names its day and score, and a screen reader hears them all.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AreaCheck } from '../../services/fiveSAreas.service';
import { dayOfStamp } from '../../utils/localDay';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { CHECKS_SHOWN } from './areas';

const WIDTH = 226;
const HEIGHT = 56;
/** Room for the end's dot, so it is not cut off at the edge. */
const PAD = 6;
/** The usual bottom of the scale; a worse check pulls it down instead of falling off the drawing. */
const LOW = 50;

const ScoreLine: React.FC<{ checks: AreaCheck[]; below: boolean }> = ({ checks, below }) => {
  const { t } = useTranslation();
  const low = Math.min(LOW, ...checks.map(({ score }) => score));
  const yOf = (score: number) => PAD + ((100 - score) / (100 - low)) * (HEIGHT - 2 * PAD);
  const xOf = (index: number) => WIDTH - PAD - (checks.length - 1 - index) * ((WIDTH - 2 * PAD) / (CHECKS_SHOWN - 1));
  const points = checks.map(({ score }, index) => [xOf(index), yOf(score)]);
  const [endX, endY] = points[points.length - 1] ?? [];

  return (
    <svg
      role="img"
      aria-label={
        checks.length
          ? t('areas.line', { checks: checks.length, scores: checks.map(({ score }) => score).join(', '), standard: AUDIT_PASSING_SCORE })
          : t('areas.neverChecked')
      }
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={`block h-auto w-full ${below ? 'text-red-700 dark:text-red-400' : 'text-blue-600 dark:text-blue-400'}`}
    >
      <line x1="0" x2={WIDTH} y1={yOf(AUDIT_PASSING_SCORE)} y2={yOf(AUDIT_PASSING_SCORE)} strokeDasharray="4 4" className="stroke-gray-400 dark:stroke-gray-500" />
      <polyline points={points.map((point) => point.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {checks.length > 0 && <circle cx={endX} cy={endY} r="4.5" fill="currentColor" strokeWidth="2" className="stroke-white dark:stroke-gray-800" />}
      {checks.map(({ on, score }, index) => (
        <circle key={`${on}-${index}`} cx={xOf(index)} cy={yOf(score)} r="9" fill="transparent">
          <title>{`${dayOfStamp(on)}: ${score}%`}</title>
        </circle>
      ))}
    </svg>
  );
};

export default ScoreLine;
