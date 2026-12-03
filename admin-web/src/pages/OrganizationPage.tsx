/**
 * /organization - the organisation as a small 2D world, or as a sheet (PLAN_V2 M13). One set of data, two views:
 *
 *   Map    the city: every branch is a building whose windows light up by how its people are doing (calm, busy,
 *          strained); open a building to see its floors (departments) and rooms (teams), with a card chip for
 *          each person; project teams sit apart as meeting rooms with an end date.
 *   Sheet  the same thing as rows - branch, department, team, person, level, load, pressure - to scan or download.
 *
 * Clicking a person opens their card (PersonCard) and, for a manager, their work profile; the person may set their
 * own age settings there. An administrator (org:update) adds and removes branches and teams, places departments
 * and moves people. Removing anything asks first and says where its contents go; the server does the same.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Download, LayoutGrid, Plus, Table2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Input from '../components/common/Input';
import Modal from '../components/common/Modal';
import PersonCard from '../components/people/PersonCard';
import ProfileEditor from '../components/people/ProfileEditor';
import LeavePanel from '../components/people/LeavePanel';
import CredentialsSection from '../components/people/CredentialsSection';
import AssignmentHistory from '../components/people/AssignmentHistory';
import { applyMoves, DraftMove } from '../components/people/simulate';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { AssignmentPolicy, workloadService } from '../services/workload.service';
import { BranchNode, DepartmentNode, OrgMap, orgService, PersonCard as CardData, PlaceStatus } from '../services/org.service';

const statusStyle: Record<PlaceStatus, { wall: string; window: string }> = {
  calm: { wall: 'bg-emerald-50 border-emerald-300 dark:bg-emerald-950/30 dark:border-emerald-800', window: 'bg-emerald-400' },
  busy: { wall: 'bg-amber-50 border-amber-300 dark:bg-amber-950/30 dark:border-amber-800', window: 'bg-amber-400' },
  strained: { wall: 'bg-red-50 border-red-300 dark:bg-red-950/30 dark:border-red-800', window: 'bg-red-500' },
};

type View = 'map' | 'sheet';
type Pending = { kind: 'branch' | 'team'; id: string; name: string } | null;

const OrganizationPage: React.FC = () => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const canShape = hasPermission('org:update');
  // A manager of people drafts moves too, and sends the draft for an administrator to approve (M13).
  const canPropose = !canShape && hasPermission('people:update');
  const [proposal, setProposal] = useState<{ reason: string; sent: boolean } | null>(null);
  const [map, setMap] = useState<OrgMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>('map');
  const [openBranch, setOpenBranch] = useState<string | null>(null);
  const [openCard, setOpenCard] = useState<CardData | null>(null);
  const [branchName, setBranchName] = useState('');
  const [teamDraft, setTeamDraft] = useState<{ departmentId: string; name: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [policy, setPolicy] = useState<AssignmentPolicy | null>(null);
  // "What if": moves drafted on screen and shown on a copy of the map; saved only on "Apply" (simulate.ts).
  const [simulating, setSimulating] = useState(false);
  const [draft, setDraft] = useState<Record<string, DraftMove>>({});
  const [policyNote, setPolicyNote] = useState<string | null>(null);

  // The rule for giving out work (M12) belongs to whoever shapes the organisation.
  useEffect(() => {
    if (canShape) workloadService.policy().then(setPolicy).catch(() => undefined);
  }, [canShape]);

  // Saved only when a number was changed: leaving a field untouched writes nothing.
  const [policyDirty, setPolicyDirty] = useState(false);

  const savePolicy = async (next: AssignmentPolicy) => {
    setPolicy(next);
    setPolicyDirty(false);
    setPolicyNote(null);
    try {
      setPolicy(await workloadService.setPolicy(next));
      setPolicyNote(t('org.policy.saved'));
    } catch (saveError) {
      setPolicyNote(apiErrorMessage(saveError, t));
    }
  };

  const load = useCallback(
    () =>
      orgService
        .map()
        .then(setMap)
        .catch((loadError) => setError(apiErrorMessage(loadError, t))),
    [t],
  );
  useEffect(() => {
    load();
  }, [load]);

  const change = async (step: () => Promise<OrgMap>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await step();
      setMap(next);
      setOpenCard((card) => (card ? next.cards.find((c) => c.userId === card.userId) ?? null : null));
      return true;
    } catch (changeError) {
      setError(apiErrorMessage(changeError, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const cardOf = useMemo(() => new Map((map?.cards ?? []).map((card) => [card.userId, card])), [map]);
  const people = (ids: string[]) => ids.map((id) => cardOf.get(id)).filter(Boolean) as CardData[];
  const allDepartments = useMemo(
    () => (map ? [...map.tree.branches.flatMap((b) => b.departments), ...map.tree.unbranched] : []),
    [map],
  );
  const teamOptions = allDepartments.flatMap((d) => d.teams.map((team) => ({ id: team.id, label: `${d.name} / ${team.name}` })));

  const chips = (ids: string[]) => (
    <div className="grid gap-1 sm:grid-cols-2">
      {people(ids).map((card) => (
        <PersonCard key={card.userId} card={card} compact onOpen={setOpenCard} />
      ))}
    </div>
  );

  const floor = (department: DepartmentNode) => (
    <div key={department.id} className={`rounded-xl border-2 p-3 ${statusStyle[department.status].wall}`} data-testid={`floor-${department.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-gray-900 dark:text-white">{department.name}</h3>
        <span className="text-xs text-gray-600 dark:text-gray-300">{t('org.peopleCount', { count: department.counts.people })}</span>
      </div>
      {canShape && (
        <label className="mt-1 block text-xs text-gray-600 dark:text-gray-400">
          {t('org.inBranch')}{' '}
          <select
            className="rounded border border-gray-300 px-1 py-0.5 dark:border-gray-600 dark:bg-gray-800"
            value={map?.tree.branches.find((b) => b.departments.some((d) => d.id === department.id))?.id ?? ''}
            disabled={busy}
            onChange={(event) => change(() => orgService.placeDepartment(department.id, event.target.value || null))}
          >
            <option value="">{t('org.noBranch')}</option>
            {map?.tree.branches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </select>
        </label>
      )}
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {department.teams.map((team) => (
          <div key={team.id} className="rounded-lg border border-dashed border-gray-300 bg-white/70 p-2 dark:border-gray-600 dark:bg-gray-900/60">
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-700 dark:text-gray-200">
              <span>🚪 {team.name}</span>
              {canShape && (
                <button type="button" className="text-gray-500 hover:text-red-700 hover:underline" aria-label={t('org.removeTeamFor', { name: team.name })} onClick={() => setPending({ kind: 'team', id: team.id, name: team.name })}>
                  {t('org.remove')}
                </button>
              )}
            </div>
            {team.people.length ? chips(team.people) : <p className="text-xs text-gray-500">{t('org.emptyRoom')}</p>}
          </div>
        ))}
        {department.noTeam.length > 0 && (
          <div className="rounded-lg bg-white/50 p-2 dark:bg-gray-900/40">
            <div className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">{t('org.noTeam')}</div>
            {chips(department.noTeam)}
          </div>
        )}
      </div>
      {canShape &&
        (teamDraft?.departmentId === department.id ? (
          <form
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              if (teamDraft.name.trim() && (await change(() => orgService.addTeam(department.id, teamDraft.name)))) setTeamDraft(null);
            }}
          >
            <Input label={t('org.teamName')} value={teamDraft.name} onChange={(e) => setTeamDraft({ ...teamDraft, name: e.target.value })} />
            <Button type="submit" size="sm" disabled={busy}>{t('org.addTeam')}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setTeamDraft(null)}>{t('common.cancel')}</Button>
          </form>
        ) : (
          <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => setTeamDraft({ departmentId: department.id, name: '' })}>
            <Plus className="h-3 w-3" aria-hidden="true" /> {t('org.addTeam')}
          </button>
        ))}
    </div>
  );

  /** A building on the city view: a roof, a wall with one lit window per person, the name and counts. */
  const building = (branch: BranchNode) => {
    const style = statusStyle[branch.status];
    return (
      <button
        key={branch.id}
        type="button"
        data-testid={`building-${branch.id}`}
        aria-label={t('org.openBuilding', { name: branch.name, status: t(`org.status.${branch.status}`) })}
        onClick={() => setOpenBranch(branch.id)}
        className="group flex flex-col items-center text-left"
      >
        <span className="h-0 w-0 border-x-[56px] border-b-[28px] border-x-transparent border-b-gray-400 dark:border-b-gray-600" aria-hidden="true" />
        <span className={`w-28 rounded-b-md border-2 p-2 transition-transform group-hover:-translate-y-1 ${style.wall}`}>
          <span className="grid grid-cols-4 gap-1" aria-hidden="true">
            {Array.from({ length: Math.max(branch.counts.people, 4) }, (_, i) => (
              <span key={i} className={`h-3 rounded-sm ${i < branch.counts.people ? style.window : 'bg-gray-200 dark:bg-gray-700'}`} />
            ))}
          </span>
        </span>
        <span className="mt-2 text-sm font-semibold text-gray-900 dark:text-white">{branch.name}</span>
        <span className="text-xs text-gray-500">
          {t('org.peopleCount', { count: branch.counts.people })} · {t(`org.status.${branch.status}`)}
        </span>
      </button>
    );
  };

  const sheetRows = useMemo(() => {
    if (!map) return [];
    const rows: Array<{ branch: string; department: string; team: string; card: CardData }> = [];
    const add = (branch: string, department: DepartmentNode) => {
      department.teams.forEach((team) => people(team.people).forEach((card) => rows.push({ branch, department: department.name, team: team.name, card })));
      people(department.noTeam).forEach((card) => rows.push({ branch, department: department.name, team: '', card }));
    };
    map.tree.branches.forEach((branch) => branch.departments.forEach((d) => add(branch.name, d)));
    map.tree.unbranched.forEach((d) => add('', d));
    people(map.tree.noDepartment).forEach((card) => rows.push({ branch: '', department: '', team: '', card }));
    return rows;
    // people() reads cardOf, which follows map.
  }, [map, cardOf]);

  const download = () => {
    const header = [t('org.sheet.branch'), t('org.sheet.department'), t('org.sheet.team'), t('org.sheet.person'), t('org.sheet.position'), t('org.sheet.level'), t('org.sheet.load'), t('org.sheet.pressure')];
    const cell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = sheetRows.map((row) =>
      [row.branch, row.department, row.team, row.card.name, row.card.position, row.card.level, row.card.workload?.pressure.percent ?? '', row.card.workload?.pressure.score ?? ''].map(cell).join(','),
    );
    const blob = new Blob([`\uFEFF${[header.map(cell).join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `organization-${map?.today ?? 'today'}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  if (!map) {
    return error ? <p role="alert" className="text-sm text-red-600">{error}</p> : <Card loading><div /></Card>;
  }

  // The map as drawn: the saved one, or the copy with the drafted moves applied.
  const tree = simulating ? applyMoves(map.tree, map.cards, draft) : map.tree;
  const branch = tree.branches.find((b) => b.id === openBranch);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('org.title')}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('org.subtitle')}</p>
        </div>
        <div role="radiogroup" aria-label={t('org.view')} className="flex gap-2">
          {(['map', 'sheet'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={view === key}
              onClick={() => setView(key)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-medium ${
                view === key ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900' : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'
              }`}
            >
              {key === 'map' ? <LayoutGrid className="h-4 w-4" aria-hidden="true" /> : <Table2 className="h-4 w-4" aria-hidden="true" />}
              {t(`org.views.${key}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-gray-600 dark:text-gray-300" aria-label={t('org.legend')}>
        {(['calm', 'busy', 'strained'] as const).map((status) => (
          <span key={status} className="inline-flex items-center gap-1">
            <span className={`h-3 w-3 rounded-sm ${statusStyle[status].window}`} aria-hidden="true" /> {t(`org.status.${status}`)}
          </span>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {(canShape || canPropose) && view === 'map' && (
        <div
          className={`flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm ${
            simulating ? 'border-indigo-300 bg-indigo-50 text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-100' : 'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-300'
          }`}
          data-testid="what-if"
        >
          {simulating ? (
            <>
              <span className="flex-1">{t('org.whatIf.active', { count: Object.keys(draft).length })}</span>
              {canPropose && (
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    setBusy(true);
                    setError(null);
                    try {
                      await orgService.proposeMoves(
                        Object.entries(draft).map(([userId, to]) => ({ userId, departmentId: to.departmentId ?? null, teamId: to.teamId ?? null })),
                        proposal?.reason ?? '',
                      );
                      setDraft({});
                      setSimulating(false);
                      setProposal({ reason: '', sent: true });
                    } catch (sendError) {
                      setError(apiErrorMessage(sendError, t));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <input
                    className="rounded border border-indigo-300 px-2 py-1 text-sm dark:border-indigo-700 dark:bg-gray-900"
                    aria-label={t('org.whatIf.reason')}
                    placeholder={t('org.whatIf.reason')}
                    value={proposal?.reason ?? ''}
                    onChange={(event) => setProposal({ reason: event.target.value, sent: false })}
                  />
                  <Button type="submit" size="sm" disabled={busy || !Object.keys(draft).length}>
                    {t('org.whatIf.propose')}
                  </Button>
                </form>
              )}
              {canShape && (
              <Button
                type="button"
                size="sm"
                disabled={busy || !Object.keys(draft).length}
                onClick={async () => {
                  // One move at a time, in the order drafted; the map is read again after the last.
                  for (const [userId, to] of Object.entries(draft)) {
                    const done = await change(() => orgService.movePerson(userId, to.teamId ? { teamId: to.teamId } : { departmentId: to.departmentId }));
                    if (!done) return;
                  }
                  setDraft({});
                  setSimulating(false);
                }}
              >
                {t('org.whatIf.apply')}
              </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => { setDraft({}); setSimulating(false); }}>
                {t('org.whatIf.discard')}
              </Button>
            </>
          ) : (
            <>
              <span className="flex-1">
                {proposal?.sent ? t('org.whatIf.proposed') : canPropose ? t('org.whatIf.proposeHint') : t('org.whatIf.hint')}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => setSimulating(true)}>
                {t('org.whatIf.start')}
              </Button>
            </>
          )}
        </div>
      )}

      {view === 'map' && !branch && (
        <Card>
          <div className="flex flex-wrap items-end justify-center gap-10 rounded-xl bg-gradient-to-b from-sky-100 to-emerald-50 px-4 py-8 dark:from-sky-950/40 dark:to-emerald-950/20">
            {tree.branches.map(building)}
            {tree.branches.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-300">{t('org.noBranches')}</p>}
          </div>
          {canShape && (
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                if (branchName.trim() && (await change(() => orgService.addBranch(branchName)))) setBranchName('');
              }}
            >
              <Input label={t('org.branchName')} placeholder={t('org.branchPlaceholder')} value={branchName} onChange={(e) => setBranchName(e.target.value)} />
              <Button type="submit" icon={Building2} disabled={busy}>{t('org.addBranch')}</Button>
            </form>
          )}
        </Card>
      )}

      {view === 'map' && branch && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <button type="button" className="text-sm text-blue-700 hover:underline dark:text-blue-300" onClick={() => setOpenBranch(null)}>
              ← {t('org.backToCity')}
            </button>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">🏢 {branch.name}</h2>
            {canShape && (
              <button type="button" className="text-sm text-gray-600 hover:text-red-700 hover:underline" aria-label={t('org.removeBranchFor', { name: branch.name })} onClick={() => setPending({ kind: 'branch', id: branch.id, name: branch.name })}>
                {t('org.removeBranch')}
              </button>
            )}
          </div>
          <div className="space-y-3">
            {branch.departments.map(floor)}
            {branch.departments.length === 0 && <p className="text-sm text-gray-500">{t('org.emptyBuilding')}</p>}
          </div>
        </Card>
      )}

      {view === 'map' && !branch && (tree.unbranched.length > 0 || tree.noDepartment.length > 0) && (
        <Card title={t('org.outside')}>
          <div className="space-y-3">
            {tree.unbranched.map(floor)}
            {tree.noDepartment.length > 0 && (
              <div>
                <div className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">{t('org.noDepartment')}</div>
                {chips(tree.noDepartment)}
              </div>
            )}
          </div>
        </Card>
      )}

      {view === 'map' && tree.projectTeams.length > 0 && (
        <Card title={t('org.projectTeams')} subtitle={t('org.projectTeamsHint')}>
          <div className="grid gap-3 md:grid-cols-2">
            {tree.projectTeams.map((team) => (
              <div key={team.projectId} className={`rounded-xl border-2 border-dashed p-3 ${statusStyle[team.status].wall}`}>
                <div className="mb-2 flex justify-between text-sm">
                  <span className="font-medium text-gray-900 dark:text-white">🧩 {team.name}</span>
                  {team.endsOn && <span className="text-xs text-gray-700 dark:text-gray-300">{t('org.endsOn', { date: team.endsOn.slice(0, 10) })}</span>}
                </div>
                {chips(team.people)}
              </div>
            ))}
          </div>
        </Card>
      )}

      {view === 'sheet' && (
        <Card actions={<Button type="button" size="sm" variant="outline" icon={Download} onClick={download}>{t('org.download')}</Button>}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-gray-200 text-xs uppercase text-gray-500 dark:border-gray-700">
                <tr>
                  {(['branch', 'department', 'team', 'person', 'position', 'level', 'load', 'pressure'] as const).map((key) => (
                    <th key={key} className="px-2 py-2 font-medium">{t(`org.sheet.${key}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheetRows.map((row) => (
                  <tr key={row.card.userId} className="border-b border-gray-100 dark:border-gray-800">
                    <td className="px-2 py-1.5">{row.branch || '-'}</td>
                    <td className="px-2 py-1.5">{row.department || '-'}</td>
                    <td className="px-2 py-1.5">{row.team || '-'}</td>
                    <td className="px-2 py-1.5">
                      <button type="button" className="font-medium text-blue-700 hover:underline dark:text-blue-300" onClick={() => setOpenCard(row.card)}>{row.card.name}</button>
                    </td>
                    <td className="px-2 py-1.5">{row.card.position ?? '-'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{row.card.level}</td>
                    <td className="px-2 py-1.5 tabular-nums">{row.card.workload ? `${row.card.workload.pressure.percent ?? '-'}%` : '-'}</td>
                    <td className="px-2 py-1.5 tabular-nums">{row.card.workload ? `${row.card.workload.pressure.score}/5` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {canShape && (
        <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" className="mt-1" checked={map.showAge} disabled={busy} onChange={(e) => change(() => orgService.setShowAge(e.target.checked))} />
          <span>
            {t('org.showAge')}
            <span className="block text-xs text-gray-500">{t('org.showAgeHint')}</span>
          </span>
        </label>
      )}

      {canShape && policy && (
        <Card title={t('org.policy.title')} subtitle={t('org.policy.hint')}>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <label className="text-gray-700 dark:text-gray-300">
              {t('org.policy.mode')}
              <select
                className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                value={policy.mode}
                onChange={(e) => savePolicy({ ...policy, mode: e.target.value as AssignmentPolicy['mode'] })}
              >
                <option value="warn">{t('org.policy.warn')}</option>
                <option value="limit">{t('org.policy.limit')}</option>
              </select>
            </label>
            <label className="text-gray-700 dark:text-gray-300">
              {t('org.policy.maxOpen')}
              <input
                type="number"
                min={1}
                max={50}
                className="mt-1 block w-24 rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                value={policy.maxOpen}
                onChange={(e) => {
                  setPolicy({ ...policy, maxOpen: Number(e.target.value) });
                  setPolicyDirty(true);
                }}
                onBlur={() => policyDirty && savePolicy(policy)}
              />
            </label>
            <label className="text-gray-700 dark:text-gray-300">
              {t('org.policy.maxPercent')}
              <input
                type="number"
                min={50}
                max={300}
                className="mt-1 block w-24 rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                value={policy.maxPercent}
                onChange={(e) => {
                  setPolicy({ ...policy, maxPercent: Number(e.target.value) });
                  setPolicyDirty(true);
                }}
                onBlur={() => policyDirty && savePolicy(policy)}
              />
            </label>
            {policyNote && <span role="status" className="text-gray-700 dark:text-gray-300">{policyNote}</span>}
          </div>
        </Card>
      )}

      <Modal isOpen={Boolean(openCard)} onClose={() => setOpenCard(null)} title={openCard?.name ?? ''}>
        {openCard && (
          <div className="space-y-4">
            <PersonCard card={openCard} />
            {(canShape || (canPropose && simulating)) && teamOptions.length > 0 && (
              <label className="block text-sm text-gray-700 dark:text-gray-300">
                {t('org.moveTo')}
                <select
                  className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                  value={(simulating && draft[openCard.userId] ? draft[openCard.userId].teamId : openCard.team?.id) ?? ''}
                  disabled={busy}
                  onChange={(event) => {
                    const to = event.target.value
                      ? { teamId: event.target.value, departmentId: null }
                      : { teamId: null, departmentId: openCard.department?.id ?? null };
                    if (simulating) setDraft((current) => ({ ...current, [openCard.userId]: to }));
                    else change(() => orgService.movePerson(openCard.userId, to.teamId ? { teamId: to.teamId } : { departmentId: to.departmentId }));
                  }}
                >
                  <option value="">{t('org.noTeam')}</option>
                  {teamOptions.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
            )}
            <ProfileEditor
              card={openCard}
              canManage={hasPermission('people:update')}
              isSelf={openCard.userId === user?.id}
              onSaved={() => load()}
            />
            <CredentialsSection
              card={openCard}
              canManage={hasPermission('people:update')}
              isSelf={openCard.userId === user?.id}
              onSaved={() => load()}
            />
            {/* Their leave (M12): planners see the days; the reason only the person, who recorded it, and administrators. */}
            {(openCard.userId === user?.id || hasPermission('workload:read')) && (
              <LeavePanel
                userId={openCard.userId === user?.id ? undefined : openCard.userId}
                canRecord={openCard.userId === user?.id || hasPermission('people:update')}
              />
            )}
            {/* Where they have worked (M1, M13): the person and whoever manages people; the server decides. */}
            {(openCard.userId === user?.id || hasPermission('people:update')) && (
              <AssignmentHistory userId={openCard.userId} nameOf={(id) => cardOf.get(id)?.name ?? '-'} />
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(pending)}
        title={pending?.kind === 'branch' ? t('org.removeBranchTitle') : t('org.removeTeamTitle')}
        message={
          <>
            <strong className="text-gray-900 dark:text-white">{pending?.name}</strong>{' '}
            {pending?.kind === 'branch' ? t('org.removeBranchWarning') : t('org.removeTeamWarning')}
          </>
        }
        confirmLabel={t('org.remove')}
        destructive
        loading={busy}
        onConfirm={async () => {
          const target = pending;
          if (target?.kind === 'branch') {
            await change(() => orgService.removeBranch(target.id));
            setOpenBranch(null);
          }
          if (target?.kind === 'team') await change(() => orgService.removeTeam(target.id));
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      />
    </div>
  );
};

export default OrganizationPage;
