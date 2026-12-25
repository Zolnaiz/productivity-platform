/**
 * Table view of all 5S zones with owner, stage and last audit; the alternative to the floor plan.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import ConfirmDialog from '../common/ConfirmDialog';
import EmptyState from '../common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning';
import { apiErrorMessage } from '../../i18n/apiError';
import { attachmentService } from '../../services/attachment.service';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { peopleService } from '../../services/people.service';
import type { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import type { TeamUser } from '../../types/people.types';
import { localDay } from '../../utils/localDay';
import { dueInWords } from '../widgets/myDay';
import { isBelowStandard } from './areas';
import { getAuditDueDate, isAuditDue } from './auditSchedule';
import { newZone, zoneProblems } from './zoneTable';
import { saveFile } from './floorPlanExport';
import { qrPath, qrPng, qrPngFileName, zonePath, zoneUrl } from './zoneLink';

const cell = 'w-full rounded border border-gray-300 px-2 py-1 text-sm dark:border-gray-700 dark:bg-gray-900 dark:text-white';

const QrSquare: React.FC<{ text: string; label: string }> = ({ text, label }) => {
  const code = useMemo(() => qrPath(text), [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-2 -2 ${code.size + 4} ${code.size + 4}`}
      className="h-14 w-14 bg-white"
      shapeRendering="crispEdges"
    >
      <path d={code.path} fill="#000" />
    </svg>
  );
};

interface FiveSZoneTableProps {
  /** Told whether the rows differ from what is stored, so the page keeps the table while they do. */
  onUnsaved?: (unsaved: boolean) => void;
}

/**
 * UC-19: 5S areas as a table - name, code, floor area, who answers for it,
 * the standard, a photo - with a QR code per row. The default way to set up
 * 5S; drawing a floor plan is optional and lives on its own tab.
 */
const FiveSZoneTable: React.FC<FiveSZoneTableProps> = ({ onUnsaved }) => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('zones:update');
  const [plans, setPlans] = useState<FiveSLayoutPlan[]>([]);
  const [planId, setPlanId] = useState('');
  const [zones, setZones] = useState<FiveSZone[]>([]);
  const [people, setPeople] = useState<TeamUser[]>([]);
  const [photos, setPhotos] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<FiveSZone | null>(null);
  /** The location asked for while this one still has unsaved rows. */
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const plan = plans.find((candidate) => candidate.id === planId);
  // The saved plan replaces the rows, so what was typed while it was on its way would be lost.
  const locked = !canEdit || saving;

  useUnsavedWarning(dirty);
  useEffect(() => onUnsaved?.(dirty), [dirty, onUnsaved]);

  useEffect(() => {
    Promise.all([fiveSLayoutService.getPlans(), peopleService.getMembers().catch(() => [] as TeamUser[])])
      .then(([loaded, members]) => {
        setPlans(loaded);
        setPeople(members);
        if (loaded[0]) {
          setPlanId(loaded[0].id);
          setZones(loaded[0].zones);
        }
      })
      .catch((loadError) => setError(apiErrorMessage(loadError, t)))
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    if (!zones.length) return;
    let cancelled = false;
    Promise.all(
      zones.map((zone) =>
        attachmentService
          .list('five_s_zone', zone.id)
          .then((items) => [zone.id, items.length] as const)
          .catch(() => [zone.id, 0] as const),
      ),
    ).then((counts) => {
      if (!cancelled) setPhotos(Object.fromEntries(counts));
    });
    return () => {
      cancelled = true;
    };
    // Only when the set of zones changes, not on every keystroke.
  }, [planId, zones.length]);

  // A photo hangs off the zone's id, so a row must be saved before it can carry one.
  const savedIds = new Set(plan?.zones.map((zone) => zone.id));
  const problems = zoneProblems(zones);
  const hasProblems = Object.keys(problems).length > 0;
  const today = localDay();

  const choosePlan = (id: string) => {
    const next = plans.find((candidate) => candidate.id === id);
    if (!next) return;
    setPlanId(id);
    setZones(next.zones);
    setDirty(false);
  };

  const edit = (id: string, change: Partial<FiveSZone>) => {
    setZones((current) => current.map((zone) => (zone.id === id ? { ...zone, ...change } : zone)));
    setDirty(true);
    setMessage(null);
  };

  const add = () => {
    setZones((current) => [...current, newZone(current, t('fiveSTable.newArea'))]);
    setDirty(true);
  };

  const remove = () => {
    setZones((current) => current.filter((candidate) => candidate.id !== pendingRemoval?.id));
    setPendingRemoval(null);
    setDirty(true);
  };

  const save = async () => {
    if (!plan || hasProblems) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await fiveSLayoutService.savePlan({ ...plan, zones });
      setPlans((current) => current.map((candidate) => (candidate.id === saved.id ? saved : candidate)));
      setZones(saved.zones);
      setDirty(false);
      setMessage(t('fiveSTable.saved'));
    } catch (saveError) {
      setError(apiErrorMessage(saveError, t));
    } finally {
      setSaving(false);
    }
  };

  /** Saves one area's QR as a PNG with its code and name under it, to print and stick at that area. */
  const downloadQr = async (zone: FiveSZone) => {
    if (!plan) return;
    setError(null);
    try {
      const png = await qrPng(zoneUrl(window.location.origin, plan.id, zone.id), [zone.code, zone.name]);
      saveFile(png, 'image/png', qrPngFileName(zone.code));
    } catch {
      setError(t('fiveSTable.qrDownloadFailed'));
    }
  };

  const attach = async (zone: FiveSZone, file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      await attachmentService.upload(file, { ownerType: 'five_s_zone', ownerId: zone.id, kind: 'standard' });
      setPhotos((current) => ({ ...current, [zone.id]: (current[zone.id] ?? 0) + 1 }));
    } catch (uploadError) {
      setError(apiErrorMessage(uploadError, t));
    }
  };

  if (loading) {
    return (
      <Card loading>
        <div />
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-gray-900 dark:text-white">{t('fiveSTable.title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('fiveSTable.hint')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {plans.length > 1 && (
            <select
              aria-label={t('fiveSTable.plan')}
              className={cell}
              value={planId}
              disabled={saving}
              onChange={(event) => (dirty ? setPendingPlanId(event.target.value) : choosePlan(event.target.value))}
            >
              {plans.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          )}
          {canEdit && (
            <>
              <Button type="button" variant="outline" icon={Plus} onClick={add} disabled={saving}>
                {t('fiveSTable.add')}
              </Button>
              <Button type="button" onClick={save} disabled={!dirty || saving || hasProblems}>
                {t('fiveSTable.save')}
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <p className="mt-4 text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="mt-4 text-sm text-green-700 dark:text-green-400" role="status">
          {message}
        </p>
      )}

      {zones.length === 0 ? (
        <div className="mt-4">
          <EmptyState title={t('fiveSTable.emptyTitle')} description={t('fiveSTable.emptyHint')} />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase text-gray-500 dark:text-gray-400">
              <tr>
                <th className="px-2 py-2">{t('fiveSTable.code')}</th>
                <th className="px-2 py-2">{t('fiveSTable.name')}</th>
                <th className="px-2 py-2">{t('fiveSTable.score')}</th>
                <th className="px-2 py-2">{t('fiveSTable.area')}</th>
                <th className="px-2 py-2">{t('fiveSTable.owner')}</th>
                <th className="px-2 py-2">{t('fiveSTable.standard')}</th>
                <th className="px-2 py-2">{t('fiveSTable.photo')}</th>
                <th className="px-2 py-2">{t('fiveSTable.qr')}</th>
                {canEdit && (
                  <th className="px-2 py-2">
                    <span className="sr-only">{t('fiveSRegisters.actions')}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
              {zones.map((zone) => {
                const rowProblems = problems[zone.id] ?? [];
                return (
                  <tr key={zone.id} className="align-top">
                    {/* A floor so a narrow window scrolls the table rather than
                        squeezing the code to one letter ("A" for "A01"). */}
                    <td className="w-24 min-w-[5.5rem] px-2 py-2">
                      {canEdit || !plan ? (
                        <input
                          aria-label={t('fiveSTable.codeOf', { name: zone.name })}
                          className={cell}
                          value={zone.code}
                          disabled={locked}
                          onChange={(event) => edit(zone.id, { code: event.target.value })}
                        />
                      ) : (
                        // Somebody who only checks areas came here from "Check an
                        // area": the code is their way in to the area's page and
                        // its checklist. The QR in the last column was the only
                        // one, and on a phone it is off the screen.
                        <Link
                          to={zonePath(plan.id, zone.id)}
                          title={t('fiveSTable.openZone')}
                          className="inline-block py-2 font-medium text-blue-600 hover:underline dark:text-blue-400"
                        >
                          {zone.code}
                        </Link>
                      )}
                    </td>
                    <td className="min-w-[10rem] px-2 py-2">
                      <input
                        aria-label={t('fiveSTable.nameOf', { code: zone.code })}
                        className={cell}
                        value={zone.name}
                        disabled={locked}
                        onChange={(event) => edit(zone.id, { name: event.target.value })}
                      />
                      {rowProblems.map((problem) => (
                        <p key={problem} className="mt-1 text-xs text-red-600 dark:text-red-400">
                          {t(`fiveSTable.problem.${problem}`)}
                        </p>
                      ))}
                    </td>
                    {/* How it stands, for comparing areas down one column; the checks behind it are on its card. */}
                    <td className="whitespace-nowrap px-2 py-3" data-testid={`score-${zone.code}`}>
                      <span className={`font-semibold tabular-nums ${isBelowStandard(zone.lastAuditScore) ? 'text-red-700 dark:text-red-300' : 'text-gray-900 dark:text-white'}`}>
                        {zone.lastAuditScore === undefined || zone.lastAuditScore === null ? '–' : `${Math.round(zone.lastAuditScore)}%`}
                      </span>
                      <span className={`block text-xs ${isAuditDue(zone, today) ? 'text-amber-800 dark:text-amber-300' : 'text-gray-600 dark:text-gray-400'}`}>
                        {dueInWords(getAuditDueDate(zone), today, t) || t('areas.today')}
                      </span>
                    </td>
                    <td className="w-24 min-w-[5.5rem] px-2 py-2">
                      <input
                        aria-label={t('fiveSTable.areaOf', { code: zone.code })}
                        className={cell}
                        type="number"
                        min={0}
                        step="0.1"
                        value={zone.areaSquareMetres ?? ''}
                        disabled={locked}
                        onChange={(event) =>
                          edit(zone.id, {
                            areaSquareMetres: event.target.value === '' ? undefined : Number(event.target.value),
                          })
                        }
                      />
                    </td>
                    <td className="min-w-[10rem] px-2 py-2">
                      <select
                        aria-label={t('fiveSTable.ownerOf', { code: zone.code })}
                        className={cell}
                        value={zone.ownerId ?? ''}
                        disabled={locked}
                        onChange={(event) => {
                          const person = people.find((candidate) => candidate.id === event.target.value);
                          edit(zone.id, {
                            ownerId: person?.id,
                            ownerName: person ? `${person.firstName} ${person.lastName}`.trim() : undefined,
                          });
                        }}
                      >
                        <option value="">{t('fiveSTable.noOwner')}</option>
                        {people.map((person) => (
                          <option key={person.id} value={person.id}>
                            {`${person.firstName} ${person.lastName}`.trim()}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="min-w-[14rem] px-2 py-2">
                      <textarea
                        aria-label={t('fiveSTable.standardOf', { code: zone.code })}
                        className={cell}
                        rows={2}
                        value={zone.standard}
                        disabled={locked}
                        onChange={(event) => edit(zone.id, { standard: event.target.value })}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <span className="block text-xs text-gray-600 dark:text-gray-400">
                        {t('fiveSTable.photoCount', { count: photos[zone.id] ?? 0 })}
                      </span>
                      {/* `relative` on the label keeps the visually hidden input
                          inside the table's scroll box; without it the input is
                          placed against the page and widens it on a phone. */}
                      {canEdit && savedIds.has(zone.id) && (
                        <label className="relative mt-1 inline-flex cursor-pointer items-center gap-1 text-xs text-blue-600">
                          <ImagePlus className="h-4 w-4" />
                          {t('fiveSTable.addPhoto')}
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            className="sr-only"
                            aria-label={t('fiveSTable.photoOf', { code: zone.code })}
                            onClick={(event) => {
                              // The browser says nothing when the same file is chosen again, and a corrected file has the same name.
                              event.currentTarget.value = '';
                            }}
                            onChange={(event) => attach(zone, event.target.files?.[0])}
                          />
                        </label>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {plan && (
                        <Link to={zonePath(plan.id, zone.id)} title={t('fiveSTable.openZone')}>
                          <QrSquare
                            text={zoneUrl(window.location.origin, plan.id, zone.id)}
                            label={t('fiveSTable.qrOf', { code: zone.code })}
                          />
                        </Link>
                      )}
                      {plan && (
                        <button
                          type="button"
                          className="mt-1 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                          aria-label={t('fiveSTable.downloadQrOf', { code: zone.code })}
                          onClick={() => downloadQr(zone)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          PNG
                        </button>
                      )}
                    </td>
                    {canEdit && (
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          aria-label={t('fiveSTable.removeOf', { code: zone.code })}
                          className="rounded p-1 text-gray-500 hover:text-red-600"
                          disabled={saving}
                          onClick={() => setPendingRemoval(zone)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingRemoval)}
        title={t('fiveSTable.removeTitle')}
        message={t('fiveSTable.confirmRemove', { name: pendingRemoval?.name ?? '' })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={remove}
        onCancel={() => setPendingRemoval(null)}
      />
      <ConfirmDialog
        isOpen={pendingPlanId !== null}
        title={t('fiveSTable.discardTitle')}
        message={t('fiveSTable.discardBody', { name: plan?.name ?? '' })}
        confirmLabel={t('fiveSTable.discard')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          if (pendingPlanId) choosePlan(pendingPlanId);
          setPendingPlanId(null);
        }}
        onCancel={() => setPendingPlanId(null)}
      />
    </Card>
  );
};

export default FiveSZoneTable;
