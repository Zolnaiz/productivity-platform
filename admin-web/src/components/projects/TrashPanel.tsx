/**
 * The 30-day trash on the projects page (PLAN_V2 M2): projects and tasks deleted in the last 30 days, each with the
 * days it has left, and a button that brings it back. Closed until opened, so the page does not read the trash on
 * every visit. A task whose project is in the trash says so and is restored after the project; a project is
 * restored only by whoever may delete projects (`canRestoreProjects`), and the server checks both again.
 * After a restore the page reloads its projects and tasks through `onRestored`.
 */
import React, { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import { apiErrorMessage } from '../../i18n/apiError';
import { TrashItem, trashService } from '../../services/trash.service';
import { dayOfStamp } from '../../utils/localDay';

interface TrashPanelProps {
  canRestoreProjects: boolean;
  onRestored: () => void;
}

const TrashPanel: React.FC<TrashPanelProps> = ({ canRestoreProjects, onRestored }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<TrashItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      setItems(await trashService.list());
    } catch (failure) {
      setItems([]);
      setError(apiErrorMessage(failure, t));
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void load();
  };

  const restore = async (item: TrashItem) => {
    setBusyId(item.id);
    setError(null);
    try {
      await trashService.restore(item);
      await load();
      onRestored();
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusyId(null);
    }
  };

  if (!trashService.trashAvailable()) return null;

  return (
    <Card>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-2 text-left font-medium text-gray-900 dark:text-white">
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        {t('trash.title')}
        <span className="text-sm font-normal text-gray-500">{t('trash.hint')}</span>
      </button>

      {open && (
        <div className="mt-3">
          {error && (
            <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-300">
              {error}
            </p>
          )}
          {items === null && <p className="text-sm text-gray-500">{t('trash.loading')}</p>}
          {items?.length === 0 && <p className="text-sm text-gray-500">{t('trash.empty')}</p>}
          {Boolean(items?.length) && (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {items?.map((item) => {
                const blocked = item.kind === 'project' ? !canRestoreProjects : item.waitsForProject;
                return (
                  <li key={`${item.kind}-${item.id}`} data-testid="trash-item" className="flex items-start justify-between gap-3 py-2">
                    <div className="min-w-0 text-sm">
                      <div className="font-medium text-gray-900 dark:text-white">
                        <span className="mr-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">{t(`trash.kind.${item.kind}`)}</span>
                        {item.name}
                      </div>
                      <div className="text-xs text-gray-500">
                        {item.projectName && `${item.projectName} · `}
                        {t('trash.deleted', { date: dayOfStamp(item.deletedAt) })} · {t('trash.daysLeft', { count: item.daysLeft })}
                        {item.waitsForProject && ` · ${t('trash.projectFirst')}`}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      icon={RotateCcw}
                      disabled={blocked || busyId !== null}
                      aria-label={t('trash.restoreFor', { name: item.name })}
                      onClick={() => restore(item)}
                    >
                      {t('trash.restore')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
};

export default TrashPanel;
