/**
 * The "Structure" tab of /skills (PLAN_V2 M1 "Албан тушаал"): positions as a tree by whom they report to, each with
 * its unit, grade band, seats (filled of headcount, open, over) and who holds it - mainly and as an extra position.
 *
 * An administrator (org:update) sets where a position sits: unit, number of seats, the position it reports to; the
 * server refuses a loop (backend operations/positions.ts). Whoever manages people (people:update) gives somebody an
 * extra position and ends one; an ended one is kept with its dates on the server. The requirements, family and grade
 * of a position stay on the "Positions" tab.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { peopleService } from '../../services/people.service';
import { flattenPositions, PositionNode, positionsService } from '../../services/positions.service';
import { Department, memberName, TeamUser } from '../../types/people.types';
import { dayOfStamp } from '../../utils/localDay';

interface Props {
  /** The organisation's people, already loaded by the page. */
  members: TeamUser[];
}

const fieldClass = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800';

const PositionsStructure: React.FC<Props> = ({ members }) => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const canPlace = hasPermission('org:update');
  const canGive = hasPermission('people:update');
  const [tree, setTree] = useState<PositionNode[] | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [editing, setEditing] = useState<{ position: string; departmentId: string; headcount: string; reportsTo: string } | null>(null);
  const [extra, setExtra] = useState({ userId: '', position: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      positionsService
        .structure()
        .then(setTree)
        .catch((loadError) => setError(apiErrorMessage(loadError, t))),
    [t],
  );
  useEffect(() => {
    load();
    peopleService.getDepartments().then(setDepartments).catch(() => undefined);
  }, [load]);

  /** Runs one change, then reads the tree again; the server's refusal is shown as it worded it. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
      return true;
    } catch (runError) {
      setError(apiErrorMessage(runError, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const savePlace = async () => {
    if (!editing) return;
    const headcount = editing.headcount.trim() === '' ? null : Number(editing.headcount);
    const done = await run(() =>
      positionsService.setPlace({ position: editing.position, departmentId: editing.departmentId || null, headcount, reportsTo: editing.reportsTo || null }),
    );
    if (done) setEditing(null);
  };

  const giveExtra = async () => {
    if (!extra.userId || !extra.position.trim()) return;
    const done = await run(() => positionsService.addExtra(extra.userId, extra.position.trim()));
    if (done) setExtra({ userId: '', position: '' });
  };

  const flat = flattenPositions(tree ?? []);

  const seatsText = (node: PositionNode) =>
    node.seats.headcount === null
      ? t('positions.filledOnly', { filled: node.seats.filled })
      : t('positions.seats', { filled: node.seats.filled, headcount: node.seats.headcount });

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}
      <Card title={t('positions.title')} subtitle={t('positions.hint')} loading={tree === null}>
        {tree && !flat.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('positions.none')}</p>}
        <ul className="space-y-2">
          {flat.map(({ node, depth }) => (
            <li
              key={node.positionKey}
              className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
              style={{ marginLeft: `${Math.min(depth, 6) * 1.25}rem` }}
              data-testid={`position-${node.positionKey}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-gray-900 dark:text-white">
                    {node.position}
                    {node.gradeBand && <span className="ml-2 rounded bg-gray-100 px-1.5 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300">{node.gradeBand}</span>}
                  </div>
                  <div className="text-xs text-gray-600 dark:text-gray-400">
                    {node.departmentName ?? t('positions.noUnit')}
                    {' · '}
                    {seatsText(node)}
                    {node.seats.open !== null && node.seats.open > 0 && <> · {t('positions.open', { count: node.seats.open })}</>}
                  </div>
                  {node.seats.over && <div className="text-xs font-medium text-amber-700 dark:text-amber-300">{t('positions.over')}</div>}
                  {node.holders.length > 0 && <div className="mt-1 text-sm text-gray-700 dark:text-gray-300">{node.holders.map((holder) => holder.name).join(', ')}</div>}
                  {node.extraHolders.map((holder) => (
                    <div key={holder.id} className="mt-1 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                      <span>{t('positions.extraHolder', { name: holder.name, since: dayOfStamp(holder.startedAt) })}</span>
                      {canGive && (
                        <button type="button" className="text-xs text-gray-600 hover:underline dark:text-gray-400" disabled={busy} onClick={() => run(() => positionsService.endExtra(holder.id))}>
                          {t('positions.endExtra')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {canPlace && editing?.position !== node.position && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setEditing({
                        position: node.position,
                        departmentId: node.departmentId ?? '',
                        headcount: node.seats.headcount === null ? '' : String(node.seats.headcount),
                        reportsTo: node.reportsTo ?? '',
                      })
                    }
                  >
                    {t('positions.place')}
                  </Button>
                )}
              </div>
              {editing?.position === node.position && (
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <label className="text-sm text-gray-700 dark:text-gray-300">
                    {t('positions.unit')}
                    <select className={fieldClass} value={editing.departmentId} onChange={(event) => setEditing({ ...editing, departmentId: event.target.value })}>
                      <option value="">{t('positions.noUnit')}</option>
                      {departments.map((department) => (
                        <option key={department.id} value={department.id}>{department.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-300">
                    {t('positions.headcount')}
                    <input className={fieldClass} type="number" min={0} max={999} value={editing.headcount} onChange={(event) => setEditing({ ...editing, headcount: event.target.value })} />
                  </label>
                  <label className="text-sm text-gray-700 dark:text-gray-300">
                    {t('positions.reportsTo')}
                    <select className={fieldClass} value={editing.reportsTo} onChange={(event) => setEditing({ ...editing, reportsTo: event.target.value })}>
                      <option value="">{t('positions.top')}</option>
                      {flat
                        .filter((option) => option.node.positionKey !== node.positionKey)
                        .map((option) => (
                          <option key={option.node.positionKey} value={option.node.positionKey}>{option.node.position}</option>
                        ))}
                    </select>
                  </label>
                  <div className="flex gap-2 sm:col-span-3">
                    <Button type="button" size="sm" disabled={busy} onClick={savePlace}>
                      {t('positions.save')}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>
                      {t('positions.cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {canGive && (
        <Card title={t('positions.giveExtra')} subtitle={t('positions.giveExtraHint')}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('positions.person')}
              <select className={fieldClass} value={extra.userId} onChange={(event) => setExtra({ ...extra, userId: event.target.value })}>
                <option value="">{t('positions.choosePerson')}</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>{memberName(member)}</option>
                ))}
              </select>
            </label>
            <label className="text-sm text-gray-700 dark:text-gray-300">
              {t('positions.extraPosition')}
              <input className={fieldClass} list="position-titles" value={extra.position} onChange={(event) => setExtra({ ...extra, position: event.target.value })} />
              <datalist id="position-titles">
                {flat.map(({ node }) => (
                  <option key={node.positionKey} value={node.position} />
                ))}
              </datalist>
            </label>
            <div className="flex items-end">
              <Button type="button" size="sm" disabled={busy || !extra.userId || !extra.position.trim()} onClick={giveExtra}>
                {t('positions.give')}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};

export default PositionsStructure;
