/**
 * The areas page's records (FiveSPage): the plans, how each area has stood, and the cards made of both (areas.ts).
 * Read again every time the cards come back on screen, since the table and the map beside them change the same plans.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { AreaStanding, fiveSAreasService } from '../../services/fiveSAreas.service';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import type { FiveSLayoutPlan } from '../../types/fiveS.types';
import { localDay } from '../../utils/localDay';
import { areaCards } from './areas';

export const useAreas = (shown: boolean) => {
  const { t } = useTranslation();
  const [plans, setPlans] = useState<FiveSLayoutPlan[] | null>(null);
  const [standings, setStandings] = useState<AreaStanding[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** The cards still stand on the plans' own last scores when only the earlier checks cannot be read. */
  const [historyFailed, setHistoryFailed] = useState(false);

  const read = useCallback(async () => {
    setError(null);
    const [loaded, standing] = await Promise.allSettled([fiveSLayoutService.getPlans(), fiveSAreasService.standing()]);
    if (loaded.status === 'rejected') setError(apiErrorMessage(loaded.reason, t));
    else setPlans(loaded.value);
    if (standing.status === 'fulfilled') setStandings(standing.value);
    setHistoryFailed(standing.status === 'rejected');
  }, [t]);

  useEffect(() => {
    if (shown) void read();
  }, [shown, read]);

  const today = localDay();
  const cards = useMemo(() => areaCards(plans ?? [], standings, today), [plans, standings, today]);

  return { plans: plans ?? [], cards, today, loading: !plans && !error, error, historyFailed, retry: read };
};
