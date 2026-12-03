/**
 * "Arrange my home page" (PLAN_V2 M10): the widgets this person can have, each with a show/hide switch, up/down
 * buttons and a width (a third, two thirds or the full row of a wide screen). Nothing changes on the page until Save; Default puts back the page's own order. The page passes which
 * widgets the person can have (dashboardLayout.ts visibleWidgets) and saves through dashboardLayout.service.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import Button from '../common/Button';
import Card from '../common/Card';
import { defaultLayout, moveWidget, resizeWidget, toggleWidget, WIDGET_SIZES, widthOf, WidgetId, WidgetPlace, WidgetSize } from './dashboardLayout';

interface Props {
  layout: WidgetPlace[];
  available: (id: WidgetId) => boolean;
  onSave: (next: WidgetPlace[]) => Promise<void>;
  onClose: () => void;
}

const DashboardCustomizer = ({ layout, available, onSave, onClose }: Props) => {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(layout);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rows = draft.filter((place) => available(place.id));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      onClose();
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={t('dashboard.arrange.title')} subtitle={t('dashboard.arrange.hint')}>
      <ul className="divide-y divide-gray-200 text-sm dark:divide-gray-700" data-testid="dashboard-arrange">
        {rows.map((place, index) => {
          const name = t(`dashboard.arrange.widgets.${place.id}`);
          return (
            <li key={place.id} className="flex items-center justify-between gap-3 py-2">
              <label className="inline-flex items-center gap-2 text-gray-800 dark:text-gray-200">
                <input type="checkbox" checked={!place.hidden} onChange={() => setDraft(toggleWidget(draft, place.id))} />
                {name}
              </label>
              <span className="flex items-center gap-1">
                <select
                  className="rounded border border-gray-300 px-1 py-0.5 text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
                  aria-label={t('dashboard.arrange.size', { name })}
                  value={widthOf(draft, place.id)}
                  onChange={(event) => setDraft(resizeWidget(draft, place.id, Number(event.target.value) as WidgetSize))}
                >
                  {WIDGET_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {t(`dashboard.arrange.sizes.${size}`)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="rounded border border-gray-300 px-2 py-0.5 text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
                  aria-label={t('dashboard.arrange.up', { name })}
                  disabled={index === 0}
                  onClick={() => setDraft(moveWidget(draft, place.id, -1, available))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="rounded border border-gray-300 px-2 py-0.5 text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:text-gray-300"
                  aria-label={t('dashboard.arrange.down', { name })}
                  disabled={index === rows.length - 1}
                  onClick={() => setDraft(moveWidget(draft, place.id, 1, available))}
                >
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" onClick={save} disabled={saving}>{t('dashboard.arrange.save')}</Button>
        <Button type="button" variant="secondary" onClick={() => setDraft(defaultLayout())}>{t('dashboard.arrange.reset')}</Button>
        <Button type="button" variant="secondary" onClick={onClose}>{t('dashboard.arrange.cancel')}</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </Card>
  );
};

export default DashboardCustomizer;
