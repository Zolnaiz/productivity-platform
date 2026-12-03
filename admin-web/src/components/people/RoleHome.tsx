/**
 * The part of the home page that depends on who is looking (PLAN_V2 M14). One system, different first screens:
 *
 *   everybody          my card - level, points, workload against my capacity, work pressure, my feeling
 *   manager            + directives given to me: accept, link the projects I broke them into, mark done; the KPIs
 *                      (M&E indicators) each is measured by, with where they stand now
 *   boss (directives:create)   + the big picture: every building's state, how many people are over capacity or
 *                      late, and the directives I gave with their progress; and a form to give a new one
 *
 * Everything here is optional on the page: if a request fails the block is left out and the rest of the home
 * page stands. The server decides what each person may see; this only lays it out.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import { Directive, OrgMap, orgService, PersonCard as CardData } from '../../services/org.service';
import { Project } from '../../types/operations.types';
import Button from '../common/Button';
import Card from '../common/Card';
import Input from '../common/Input';
import PersonCard from './PersonCard';

const statusDot = { calm: 'bg-emerald-500', busy: 'bg-amber-500', strained: 'bg-red-600' };

const kpiTone: Record<string, string> = {
  achieved: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  on_track: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  at_risk: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  off_track: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
};

const DirectiveRow = ({
  directive,
  nameOf,
  projects,
  indicatorChoices,
  mine,
  onChange,
}: {
  directive: Directive;
  nameOf: (id: string) => string;
  projects: Project[];
  /** The organisation's M&E indicators, to measure the directive by. */
  indicatorChoices: Array<{ id: string; name: string; unit: string }>;
  /** The viewer is the manager it was given to. */
  mine: boolean;
  onChange: (next: Directive) => void;
}) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (step: () => Promise<Directive>) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await step());
    } catch (stepError) {
      setError(apiErrorMessage(stepError, t));
    } finally {
      setBusy(false);
    }
  };
  const unlinked = projects.filter((project) => !directive.projectIds.includes(project.id));
  const kpis = directive.indicators ?? [];
  const freeKpis = indicatorChoices.filter((choice) => !kpis.some((kpi) => kpi.id === choice.id));
  // The boss ties KPIs on from the start; the manager once accepted; nobody once done (the server checks the same).
  const canTieKpi = directive.status !== 'done' && (!mine || directive.status === 'accepted');

  return (
    <li className="rounded-lg border border-gray-200 p-3 dark:border-gray-700" data-testid={`directive-${directive.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-medium text-gray-900 dark:text-white">{directive.title}</div>
          <div className="text-xs text-gray-500">
            {mine ? t('home.directiveFrom', { name: nameOf(directive.createdBy) }) : t('home.directiveTo', { name: nameOf(directive.assigneeId) })}
            {directive.dueDate && <> · {t('plan.due', { date: directive.dueDate.slice(0, 10) })}</>}
            {directive.late && <span className="ml-1 font-medium text-red-600">{t('plan.late')}</span>}
          </div>
        </div>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs dark:bg-gray-800">{t(`home.directiveStatus.${directive.status}`)}</span>
      </div>
      {directive.description && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{directive.description}</p>}
      <div className="mt-2 h-2 rounded-full bg-gray-100 dark:bg-gray-700" aria-hidden="true">
        <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${directive.progress.percent}%` }} />
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {t('home.directiveProgress', { percent: directive.progress.percent, done: directive.progress.done, total: directive.progress.total })}
        {directive.projects.length > 0 && <> · {directive.projects.map((p) => p.name).join(', ')}</>}
      </p>
      {kpis.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={t('home.kpis')}>
          {kpis.map((kpi) => (
            <li key={kpi.id} data-testid="directive-kpi" className={`rounded px-2 py-0.5 text-xs ${kpiTone[kpi.status] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
              {kpi.name || t('home.kpiGone')}
              {kpi.latest?.value !== null && kpi.latest?.value !== undefined && (
                <>
                  {': '}
                  {kpi.latest.value} {kpi.unit}
                  {typeof kpi.targetValue === 'number' && ` / ${kpi.targetValue}`}
                </>
              )}
              {' · '}
              {t(`home.kpiStatus.${kpi.status}`, { defaultValue: kpi.status })}
              {canTieKpi && (
                <button
                  type="button"
                  className="ml-1 underline"
                  aria-label={t('home.untieKpi', { name: kpi.name })}
                  disabled={busy}
                  onClick={() => run(() => orgService.linkIndicator(directive.id, kpi.id, false))}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {mine && directive.status === 'sent' && (
          <Button type="button" size="sm" disabled={busy} onClick={() => run(() => orgService.acceptDirective(directive.id))}>
            {t('home.accept')}
          </Button>
        )}
        {directive.status === 'accepted' && unlinked.length > 0 && (
          <select
            className="rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
            value=""
            disabled={busy}
            aria-label={t('home.linkProject')}
            onChange={(e) => e.target.value && run(() => orgService.linkProject(directive.id, e.target.value, true))}
          >
            <option value="">{t('home.linkProject')}</option>
            {unlinked.map((project) => (
              <option key={project.id} value={project.id}>{project.name}</option>
            ))}
          </select>
        )}
        {canTieKpi && freeKpis.length > 0 && kpis.length < 5 && (
          <select
            className="rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
            value=""
            disabled={busy}
            aria-label={t('home.tieKpi')}
            onChange={(e) => e.target.value && run(() => orgService.linkIndicator(directive.id, e.target.value, true))}
          >
            <option value="">{t('home.tieKpi')}</option>
            {freeKpis.map((choice) => (
              <option key={choice.id} value={choice.id}>{choice.name}</option>
            ))}
          </select>
        )}
        {directive.status === 'accepted' && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => orgService.finishDirective(directive.id))}>
            {t('home.markDone')}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-sm text-red-600">{error}</p>}
    </li>
  );
};

const RoleHome = () => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const isBoss = hasPermission('directives:create');
  const getsDirectives = hasPermission('directives:read');
  const [mine, setMine] = useState<CardData | null>(null);
  const [cards, setCards] = useState<CardData[]>([]);
  const [map, setMap] = useState<OrgMap | null>(null);
  const [directives, setDirectives] = useState<Directive[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [indicatorChoices, setIndicatorChoices] = useState<Array<{ id: string; name: string; unit: string }>>([]);
  const [draft, setDraft] = useState({ title: '', description: '', dueDate: '', assigneeId: '' });
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      // The boss's map already carries every card; everybody else asks for the cards alone.
      if (isBoss) {
        const loaded = await orgService.map();
        setMap(loaded);
        setCards(loaded.cards);
        setMine(loaded.cards.find((card) => card.userId === user?.id) ?? null);
      } else {
        const loaded = await orgService.cards();
        setCards(loaded);
        setMine(loaded.find((card) => card.userId === user?.id) ?? null);
      }
    } catch {
      // Left out; the home page stands without it.
    }
    if (getsDirectives) {
      orgService.directives().then(setDirectives).catch(() => undefined);
      orgService.directiveIndicators().then(setIndicatorChoices).catch(() => undefined);
      operationsService.getProjects().then((rows) => setProjects((rows ?? []).filter((p) => p.status !== 'completed' && p.status !== 'cancelled'))).catch(() => undefined);
    }
  }, [isBoss, getsDirectives, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const nameOf = (id: string) => cards.find((card) => card.userId === id)?.name ?? '-';
  const replace = (next: Directive) => setDirectives((rows) => rows.map((row) => (row.id === next.id ? next : row)));
  const managers = cards.filter((card) => ['manager', 'admin', 'organization_admin', 'super_admin'].includes(card.role) && card.userId !== user?.id);

  const give = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setFormError(null);
    try {
      const created = await orgService.giveDirective({ ...draft, dueDate: draft.dueDate || null });
      setDirectives((rows) => [created, ...rows]);
      setDraft({ title: '', description: '', dueDate: '', assigneeId: '' });
    } catch (sendError) {
      setFormError(apiErrorMessage(sendError, t));
    } finally {
      setSending(false);
    }
  };

  const people = map?.tree.counts.people ?? 0;
  const forMe = directives.filter((row) => row.assigneeId === user?.id);
  const fromMe = directives.filter((row) => row.createdBy === user?.id);

  return (
    <div className="space-y-6" data-testid="role-home">
      {isBoss && map && (
        <Card title={t('home.bigPicture')} subtitle={t('home.bigPictureHint')} actions={<Link className="text-sm font-medium text-blue-600" to="/organization">{t('home.openMap')}</Link>}>
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <div className="text-xs text-gray-500">{t('home.people')}</div>
              <div className="text-xl font-semibold tabular-nums">{people}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{t('home.overCapacity')}</div>
              <div className={`text-xl font-semibold tabular-nums ${map.tree.counts.over ? 'text-red-600' : ''}`}>{map.tree.counts.over}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{t('home.withLateWork')}</div>
              <div className={`text-xl font-semibold tabular-nums ${map.tree.counts.late ? 'text-amber-600' : ''}`}>{map.tree.counts.late}</div>
            </div>
            <div>
              <div className="text-xs text-gray-500">{t('home.openDirectives')}</div>
              <div className="text-xl font-semibold tabular-nums">{fromMe.filter((d) => d.status !== 'done').length}</div>
            </div>
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {map.tree.branches.map((branch) => (
              <li key={branch.id} className="inline-flex items-center gap-2 rounded-full border border-gray-200 px-3 py-1 text-sm dark:border-gray-700">
                <span className={`h-2.5 w-2.5 rounded-full ${statusDot[branch.status]}`} aria-hidden="true" />
                {branch.name} · {t(`org.status.${branch.status}`)}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {mine && (
          <div>
            <h2 className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-300">{t('home.myCard')}</h2>
            <PersonCard card={mine} />
          </div>
        )}

        {(getsDirectives || isBoss) && (
          <Card title={isBoss ? t('home.directivesGiven') : t('home.directivesForMe')} className="lg:col-span-2">
            {isBoss && (
              <form onSubmit={give} className="mb-4 grid gap-2 sm:grid-cols-2" aria-label={t('home.giveDirective')}>
                <Input label={t('home.directiveTitle')} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
                <label className="text-sm text-gray-700 dark:text-gray-300">
                  {t('home.directiveAssignee')}
                  <select
                    className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800"
                    value={draft.assigneeId}
                    required
                    onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value })}
                  >
                    <option value="">{t('home.chooseManager')}</option>
                    {managers.map((card) => (
                      <option key={card.userId} value={card.userId}>{card.name}</option>
                    ))}
                  </select>
                </label>
                <Input label={t('home.directiveDescription')} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
                <Input label={t('home.directiveDue')} type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={sending}>{t('home.giveDirective')}</Button>
                  {formError && <span role="alert" className="ml-3 text-sm text-red-600">{formError}</span>}
                </div>
              </form>
            )}
            <ul className="space-y-2">
              {(isBoss ? fromMe : forMe).map((directive) => (
                <DirectiveRow
                  key={directive.id}
                  directive={directive}
                  nameOf={nameOf}
                  projects={projects}
                  indicatorChoices={indicatorChoices}
                  mine={directive.assigneeId === user?.id}
                  onChange={replace}
                />
              ))}
              {isBoss &&
                forMe.map((directive) => (
                  <DirectiveRow key={directive.id} directive={directive} nameOf={nameOf} projects={projects} indicatorChoices={indicatorChoices} mine onChange={replace} />
                ))}
            </ul>
            {(isBoss ? fromMe.length + forMe.length : forMe.length) === 0 && <p className="text-sm text-gray-500">{t('home.noDirectives')}</p>}
          </Card>
        )}
      </div>
    </div>
  );
};

export default RoleHome;
