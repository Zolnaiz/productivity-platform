/**
 * /fives - the 5S areas: as cards worst first (AreaCards), on the floor plan, or as a table to fill in. The same
 * areas three ways, the way in the address (`view`), and what the cards are narrowed to beside it (`show`).
 *
 * Who answers for what and the 5S registers are kept on this address too (`view=areas`, `view=registers`), as pages
 * of their own reached from under the cards: they are for setting 5S up, not for seeing how it stands today.
 */
import React, { useEffect, useState } from 'react';
import { ClipboardList, QrCode, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import ViewSwitch from '../components/common/ViewSwitch';
import { AUDIT_PASSING_SCORE } from '../components/charts/palette';
import AreaCards from '../components/fives/AreaCards';
import { AREA_FILTERS, AreaFilter } from '../components/fives/areas';
import FiveSFloorPlanSetup from '../components/fives/FiveSFloorPlanSetup';
import FiveSGuidelineRegisters from '../components/fives/FiveSGuidelineRegisters';
import FiveSZoneTable from '../components/fives/FiveSZoneTable';
import ScanArea from '../components/fives/ScanArea';
import { useAreas } from '../components/fives/useAreas';
import { useAuth } from '../contexts/AuthContext';

const VIEWS = ['cards', 'map', 'table'] as const;
/** Pages of their own on the same address. */
const MORE = [
  { key: 'areas', icon: UserCheck },
  { key: 'registers', icon: ClipboardList },
] as const;
type View = (typeof VIEWS)[number] | (typeof MORE)[number]['key'];

const isView = (value: string | null): value is View => [...VIEWS, ...MORE.map(({ key }) => key)].includes(value as View);

const FiveSPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const asked = searchParams.get('view');
  const view: View = isView(asked) ? asked : 'cards';
  const filter = AREA_FILTERS.find((key) => key === searchParams.get('show')) ?? null;
  const areas = useAreas(view === 'cards');
  const [scanning, setScanning] = useState(false);
  // Rows typed in the table and not saved yet: a look at another view must not lose them. Once saved, the table is made
  // again each time, so it shows what the map changed.
  const [tableUnsaved, setTableUnsaved] = useState(false);

  // The editor is heavy, so it is made only when it is first asked for - and kept from then on, so its undo steps and
  // a drawing not saved yet survive a look at the other views.
  const drawing = view === 'map' || view === 'areas';
  const [drawn, setDrawn] = useState(drawing);
  useEffect(() => {
    if (drawing) setDrawn(true);
  }, [drawing]);

  const choose = (next: View) => setSearchParams(next === 'cards' ? {} : { view: next });
  const narrow = (show: AreaFilter | null) => setSearchParams(show ? { show } : {}, { replace: true });

  const below = areas.cards.filter((card) => card.below).length;
  const summary = () => {
    if (view === 'areas' || view === 'registers') return t(`areas.more.${view}Hint`);
    // Only over the cards it counts: the map and the table change the areas without counting them again.
    if (view !== 'cards' || !areas.cards.length) return null;
    return t(below ? 'areas.summary' : 'areas.summaryMet', { below, total: areas.cards.length, standard: AUDIT_PASSING_SCORE });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="page-title">
            {t(view === 'areas' || view === 'registers' ? `areas.more.${view}` : 'areas.title')}
          </h1>
          {summary() && <p className="mt-1 text-[15px] text-gray-600 dark:text-gray-400">{summary()}</p>}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <ViewSwitch
            label={t('areas.view.label')}
            views={VIEWS.map((key) => ({ key, label: t(`areas.view.${key}`) }))}
            value={VIEWS.find((key) => key === view) ?? null}
            onChange={choose}
          />
          {view === 'cards' && (
            <Button type="button" icon={QrCode} size="touch" data-testid="scan-area" onClick={() => setScanning(true)}>
              {t('areas.scan.open')}
            </Button>
          )}
        </div>
      </div>

      {view === 'cards' && (
        <>
          {areas.error ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
              {areas.error}{' '}
              <button type="button" className="font-medium underline" onClick={() => void areas.retry()}>
                {t('areas.retry')}
              </button>
            </div>
          ) : areas.loading ? (
            <Card loading>
              <div />
            </Card>
          ) : areas.cards.length ? (
            <>
              {areas.historyFailed && (
                <p role="status" className="text-[15px] text-amber-800 dark:text-amber-300">
                  {t('areas.historyFailed')}
                </p>
              )}
              <AreaCards
                cards={areas.cards}
                plans={areas.plans}
                filter={filter}
                onFilter={narrow}
                canCheck={hasPermission('audits:create')}
                today={areas.today}
              />
            </>
          ) : (
            <EmptyState
              icon={QrCode}
              title={t('areas.empty.title')}
              description={t(hasPermission('zones:update') ? 'areas.empty.hint' : 'areas.empty.staffHint')}
              action={
                hasPermission('zones:update') && (
                  <Button type="button" size="touch" onClick={() => choose('table')}>
                    {t('areas.empty.add')}
                  </Button>
                )
              }
            />
          )}

          <nav aria-label={t('areas.more.label')} className="grid gap-4 pt-2 sm:grid-cols-2">
            {MORE.map(({ key, icon: Icon }) => (
              <Link
                key={key}
                to={`/fives?view=${key}`}
                className="flex items-start gap-3.5 rounded-xl border border-gray-200 bg-white px-[18px] py-4 transition-colors hover:border-blue-400 dark:border-gray-700 dark:bg-gray-800"
              >
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gray-600 dark:text-gray-400" aria-hidden="true" />
                <span>
                  <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">{t(`areas.more.${key}`)}</span>
                  <span className="mt-0.5 block text-sm text-gray-600 dark:text-gray-400">{t(`areas.more.${key}Hint`)}</span>
                </span>
              </Link>
            ))}
          </nav>
        </>
      )}
      {(view === 'table' || tableUnsaved) && (
        <div hidden={view !== 'table'}>
          <FiveSZoneTable onUnsaved={setTableUnsaved} />
        </div>
      )}
      {(drawn || drawing) && (
        <div hidden={!drawing} className="space-y-6">
          <FiveSFloorPlanSetup
            section={view === 'map' || view === 'areas' ? view : 'none'}
            may={{
              edit: hasPermission('zones:update'),
              addFloor: hasPermission('zones:create'),
              removeFloor: hasPermission('zones:delete'),
              raiseTasks: hasPermission('tasks:create'),
            }}
          />
        </div>
      )}
      {view === 'registers' && <FiveSGuidelineRegisters />}

      {scanning && <ScanArea areas={areas.cards} onClose={() => setScanning(false)} />}
    </div>
  );
};

export default FiveSPage;
