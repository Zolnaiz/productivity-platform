/**
 * /monitoring - monitoring and evaluation (the national M&E model, on an organisation): two tabs.
 *
 * Framework: the composite index (every indicator against its baseline = 100, weighted), how many indicators stand
 * at each status, then each pillar with its indicators - where each stands, its chart with the forecast and the path
 * to the target, what-ifs - and "does this move with that?" below. Admins (org:update) add and change pillars and
 * indicators; managers (reports:close) type the monthly values.
 * Productivity: the department accounts and the national sector benchmark (components/monitoring/ProductivityPanel).
 *
 * Numbers from GET /monitoring (backend operations/me.service.ts); the server decides who may do what.
 */
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import IndicatorCard from '../components/monitoring/IndicatorCard';
import IndicatorChart from '../components/monitoring/IndicatorChart';
import IndicatorForm from '../components/monitoring/IndicatorForm';
import ProductivityPanel from '../components/monitoring/ProductivityPanel';
import RelationshipCard from '../components/monitoring/RelationshipCard';
import { formatValue, latestComposite, statusCounts, statusTone } from '../components/monitoring/monitoringRules';
import { apiErrorMessage } from '../i18n/apiError';
import { isDemoMode } from '../services/api';
import { Framework, Indicator, IndicatorInput, IndicatorStatus, Pillar, monitoringService } from '../services/monitoring.service';
import { peopleService } from '../services/people.service';

type Tab = 'framework' | 'productivity';
const STATUSES: IndicatorStatus[] = ['achieved', 'on_track', 'at_risk', 'off_track', 'no_target', 'no_data'];

/** What is being removed, waiting for the confirmation. */
type Removal = { kind: 'pillar'; item: Pillar } | { kind: 'indicator'; item: Indicator };

const MonitoringPage = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('framework');
  const [framework, setFramework] = useState<Framework | null>(null);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Indicator | null | undefined>(undefined);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [pillarName, setPillarName] = useState('');
  const may = (permission: string) => permissions.includes('*') || permissions.includes(permission);

  const load = useCallback(
    () =>
      monitoringService
        .framework()
        .then(setFramework)
        .catch((failure) => setError(apiErrorMessage(failure, t))),
    [t],
  );

  useEffect(() => {
    load();
    peopleService.getOwnPermissions().then((access) => setPermissions(access?.permissions ?? [])).catch(() => undefined);
    peopleService
      .getDepartments()
      .then((list) => setDepartments((list ?? []).map((department) => ({ id: department.id, name: department.name }))))
      .catch(() => undefined);
  }, [load]);

  /** Runs a change, then reads the framework again; a refusal is shown at the top. */
  // One change at a time: a second press while the first is on its way would add the pillar twice.
  const [busy, setBusy] = useState(false);

  const change = async (work: () => Promise<unknown>) => {
    if (busy) return false;
    setError('');
    setBusy(true);
    try {
      await work();
      await load();
      return true;
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveIndicator = async (input: IndicatorInput) => {
    const target = editing;
    const done = await change(() => (target ? monitoringService.updateIndicator(target.id, input) : monitoringService.createIndicator(input)));
    if (done) setEditing(undefined);
  };

  const addPillar = async (event: FormEvent) => {
    event.preventDefault();
    if (await change(() => monitoringService.createPillar({ name: pillarName.trim() }))) setPillarName('');
  };

  const confirmRemoval = async () => {
    if (!removal) return;
    const target = removal;
    setRemoval(null);
    await change(() => (target.kind === 'pillar' ? monitoringService.removePillar(target.item.id) : monitoringService.removeIndicator(target.item.id)));
  };

  const canEdit = may('org:update');
  const canType = may('reports:close');
  const departmentName = (id?: string | null) => departments.find((department) => department.id === id)?.name;
  const tabClass = (name: Tab) =>
    `rounded-md px-3 py-1.5 text-sm font-medium ${tab === name ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`;

  /** One pillar's indicators (or those in none), each as a card. */
  const indicatorsOf = (pillarId: string | null) => (framework?.indicators ?? []).filter((indicator) => (indicator.pillarId ?? null) === pillarId);
  const cards = (list: Indicator[]) => (
    <div className="grid gap-4 xl:grid-cols-2">
      {list.map((indicator) => (
        <IndicatorCard
          key={`${indicator.id}-${indicator.series.length}-${indicator.reading.latest?.value ?? ''}`}
          indicator={indicator}
          month={framework?.month ?? ''}
          departmentName={departmentName(indicator.departmentId)}
          canType={canType}
          canEdit={canEdit}
          onChanged={load}
          onEdit={() => setEditing(indicator)}
          onRemove={() => setRemoval({ kind: 'indicator', item: indicator })}
        />
      ))}
    </div>
  );

  const overall = latestComposite(framework?.composite ?? []);
  const counts = statusCounts(framework?.indicators ?? []);
  const unsorted = indicatorsOf(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t('monitoring.title')}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('monitoring.subtitle')}</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          {/* The browser's print dialog also saves a PDF of the tab shown; the frame and buttons stay off the page. */}
          <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
            {t('monitoring.print')}
          </Button>
          <div role="tablist" aria-label={t('monitoring.title')} className="flex gap-1">
            <button type="button" role="tab" aria-selected={tab === 'framework'} className={tabClass('framework')} onClick={() => setTab('framework')}>
              {t('monitoring.tab.framework')}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'productivity'} className={tabClass('productivity')} onClick={() => setTab('productivity')}>
              {t('monitoring.tab.productivity')}
            </button>
          </div>
        </div>
      </div>

      {isDemoMode() && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">{t('monitoring.demo')}</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {tab === 'productivity' && <ProductivityPanel canType={canType} canSetSector={canEdit} />}

      {tab === 'framework' && framework && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title={t('monitoring.composite.title')} subtitle={t('monitoring.composite.hint')}>
              <p className="text-3xl font-semibold text-gray-900 dark:text-white" data-testid="composite-value">
                {overall ? formatValue(overall.value) : '-'}
              </p>
              {overall && (
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {t('monitoring.composite.coverage', { period: overall.period, percent: Math.round(overall.coverage * 100) })}
                </p>
              )}
              {framework.composite.filter((point) => point.value !== null).length > 1 && (
                <IndicatorChart
                  rows={framework.composite.map((point) => ({ period: point.period, actual: point.value, forecast: null, path: 100, simulated: null }))}
                  unit=""
                  height={120}
                />
              )}
            </Card>
            <Card title={t('monitoring.statusTitle')} className="lg:col-span-2">
              <ul className="flex flex-wrap gap-2" data-testid="status-counts">
                {STATUSES.map((status) => (
                  <li key={status} className={`rounded-full px-3 py-1 text-sm font-medium ${statusTone(status)}`}>
                    {t(`monitoring.status.${status}`)}: {counts[status]}
                  </li>
                ))}
              </ul>
              {canEdit && (
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <form onSubmit={addPillar} className="flex items-end gap-2 text-sm">
                    <label className="text-gray-700 dark:text-gray-300">
                      {t('monitoring.newPillar')}
                      <input
                        required
                        minLength={2}
                        maxLength={120}
                        className="mt-1 block w-56 rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                        value={pillarName}
                        onChange={(e) => setPillarName(e.target.value)}
                      />
                    </label>
                    <Button type="submit" size="sm" variant="secondary" loading={busy}>{t('monitoring.addPillar')}</Button>
                  </form>
                  <Button type="button" size="sm" onClick={() => setEditing(null)}>{t('monitoring.addIndicator')}</Button>
                </div>
              )}
            </Card>
          </div>

          {!framework.indicators.length && (
            <Card>
              <p className="text-sm text-gray-600 dark:text-gray-400">{canEdit ? t('monitoring.emptyAdmin') : t('monitoring.empty')}</p>
            </Card>
          )}

          {framework.pillars.map((pillar) => {
            const latest = latestComposite(pillar.composite);
            return (
              <section key={pillar.id} className="space-y-3" data-testid={`pillar-${pillar.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{pillar.name}</h2>
                    {pillar.description && <p className="text-sm text-gray-600 dark:text-gray-400">{pillar.description}</p>}
                  </div>
                  <div className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
                    <span>{t('monitoring.pillarIndex', { value: latest ? formatValue(latest.value) : '-' })}</span>
                    {canEdit && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => setRemoval({ kind: 'pillar', item: pillar })}>
                        {t('common.delete')}
                      </Button>
                    )}
                  </div>
                </div>
                {indicatorsOf(pillar.id).length ? cards(indicatorsOf(pillar.id)) : <p className="text-sm text-gray-500">{t('monitoring.pillarEmpty')}</p>}
              </section>
            );
          })}

          {unsorted.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t('monitoring.noPillar')}</h2>
              {cards(unsorted)}
            </section>
          )}

          <RelationshipCard indicators={framework.indicators} />
        </>
      )}

      {editing !== undefined && framework && (
        <IndicatorForm pillars={framework.pillars} departments={departments} editing={editing} onClose={() => setEditing(undefined)} onSave={saveIndicator} />
      )}
      <ConfirmDialog
        isOpen={removal !== null}
        title={t('monitoring.removeTitle')}
        message={
          removal?.kind === 'pillar'
            ? t('monitoring.removePillar', { name: removal.item.name })
            : t('monitoring.removeIndicator', { name: removal?.item.name ?? '' })
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={confirmRemoval}
        onCancel={() => setRemoval(null)}
      />
    </div>
  );
};

export default MonitoringPage;
