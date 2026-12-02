/**
 * 5S per room on the monthly report (STATUS P3-26): every room with zones in it, read per square metre of its
 * floor, worst first - open red tags per 100 m², the score weighted by the floor each zone covers beside the plain
 * average, and how much of the floor is audited at all. The numbers are the server's (backend
 * operations/five-s-rooms.ts), from the room the floor-plan editor saved on each zone.
 *
 * Hidden when no zone has a room yet: a plan without walls, or one not saved since rooms were recorded.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { RoomRow, RoomsOverview, fiveSRoomsService } from '../../services/fiveSRooms.service';
import Card from '../common/Card';

/** The worst rooms are the ones the report is for; the editor's room register lists every room. */
export const SHOWN_ROOMS = 10;

const RoomDensityCard = () => {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<RoomsOverview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fiveSRoomsService
      .overview()
      .then(setOverview)
      .catch((failure) => setError(apiErrorMessage(failure, t)));
  }, [t]);

  if (error) {
    return (
      <Card title={t('roomDensity.title')}>
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      </Card>
    );
  }
  if (!overview?.rooms.length) return null;

  /** Where the room is, for an organization with more than one plan. */
  const where = (row: RoomRow) => [row.site, row.floor].filter(Boolean).join(' · ');
  const score = (value: number | null) => (value === null ? t('roomDensity.never') : `${Math.round(value)}%`);

  return (
    <Card title={t('roomDensity.title')} subtitle={t('roomDensity.hint')}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="text-left text-xs font-medium uppercase text-gray-500">
            <tr>
              <th className="py-2 pr-4">{t('roomDensity.room')}</th>
              <th className="py-2 pr-4">{t('roomDensity.area')}</th>
              <th className="py-2 pr-4">{t('roomDensity.zones')}</th>
              <th className="py-2 pr-4">{t('roomDensity.averageScore')}</th>
              <th className="py-2 pr-4">{t('roomDensity.weightedScore')}</th>
              <th className="py-2 pr-4">{t('roomDensity.audited')}</th>
              <th className="py-2">{t('roomDensity.tags')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {overview.rooms.slice(0, SHOWN_ROOMS).map((row) => (
              <tr key={`${row.layoutId}:${row.key}`} data-testid="room-row">
                <td className="py-2 pr-4 text-gray-900 dark:text-white">
                  {row.name || <span className="text-gray-500">{t('roomDensity.unnamed')}</span>}
                  {where(row) && <span className="block text-xs text-gray-500">{where(row)}</span>}
                </td>
                <td className="py-2 pr-4 tabular-nums">{t('roomDensity.squareMetres', { value: row.areaSquareMetres })}</td>
                <td className="py-2 pr-4 tabular-nums">{row.zones}</td>
                <td className="py-2 pr-4 tabular-nums">{score(row.averageScore)}</td>
                <td className="py-2 pr-4 tabular-nums">{score(row.floorWeightedScore)}</td>
                <td className="py-2 pr-4 tabular-nums">{`${Math.round(row.auditedShare * 100)}%`}</td>
                <td className={`py-2 tabular-nums ${row.openRedTags ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                  {row.tagsPerHundred === null
                    ? row.openRedTags
                    : t('roomDensity.perHundred', { count: row.openRedTags, density: row.tagsPerHundred })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {overview.unplaced > 0 && (
        <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">
          {t('roomDensity.unplaced', { count: overview.unplaced })}
        </p>
      )}
    </Card>
  );
};

export default RoomDensityCard;
