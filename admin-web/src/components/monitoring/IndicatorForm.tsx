/**
 * Adding or changing an indicator (org:update): its name, pillar, where its values come from, which way is better,
 * the baseline month and value, the target month and value, its weight in the composite index and how it is
 * forecast. The server checks the same (backend me-framework.ts cleanIndicator) and names a wrong field.
 */
import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { INDICATOR_SOURCES, Indicator, IndicatorInput, IndicatorSource, Pillar } from '../../services/monitoring.service';
import Button from '../common/Button';
import Modal from '../common/Modal';

interface Props {
  pillars: Pillar[];
  departments: Array<{ id: string; name: string }>;
  /** The indicator being changed, or none for a new one. */
  editing?: Indicator | null;
  onClose: () => void;
  onSave: (input: IndicatorInput) => Promise<void>;
}

const LOWER_IS_BETTER: IndicatorSource[] = ['late_days', 'fix_days'];
const DEPARTMENT_SOURCES: IndicatorSource[] = ['manual', 'output_per_hour'];

const field = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';
const label = 'text-sm text-gray-700 dark:text-gray-300';

const IndicatorForm = ({ pillars, departments, editing, onClose, onSave }: Props) => {
  const { t } = useTranslation();
  const [form, setForm] = useState<IndicatorInput>({
    name: editing?.name ?? '',
    pillarId: editing?.pillarId ?? pillars[0]?.id ?? null,
    unit: editing?.unit ?? '',
    direction: editing?.direction ?? 'higher',
    source: editing?.source ?? 'manual',
    departmentId: editing?.departmentId ?? null,
    baselinePeriod: editing?.baselinePeriod ?? null,
    baselineValue: editing?.baselineValue ?? null,
    targetPeriod: editing?.targetPeriod ?? null,
    targetValue: editing?.targetValue ?? null,
    weight: editing?.weight ?? 1,
    forecastMethod: editing?.forecastMethod ?? 'trend',
  });
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof IndicatorInput>(key: K, value: IndicatorInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  const number = (value: string) => (value === '' ? null : Number(value));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={editing ? t('monitoring.editIndicator') : t('monitoring.addIndicator')} size="lg">
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className={`${label} sm:col-span-2`}>
          {t('monitoring.field.name')}
          <input required minLength={2} maxLength={160} className={field} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className={label}>
          {t('monitoring.field.pillar')}
          <select className={field} value={form.pillarId ?? ''} onChange={(e) => set('pillarId', e.target.value || null)}>
            <option value="">{t('monitoring.noPillar')}</option>
            {pillars.map((pillar) => (
              <option key={pillar.id} value={pillar.id}>{pillar.name}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('monitoring.field.source')}
          <select
            className={field}
            value={form.source}
            onChange={(e) => {
              const source = e.target.value as IndicatorSource;
              setForm((current) => ({
                ...current,
                source,
                direction: LOWER_IS_BETTER.includes(source) ? 'lower' : current.direction,
                departmentId: DEPARTMENT_SOURCES.includes(source) ? current.departmentId : null,
              }));
            }}
          >
            {INDICATOR_SOURCES.map((source) => (
              <option key={source} value={source}>{t(`monitoring.source.${source}`)}</option>
            ))}
          </select>
        </label>
        {DEPARTMENT_SOURCES.includes(form.source) && (
          <label className={label}>
            {t('monitoring.field.department')}
            <select className={field} value={form.departmentId ?? ''} onChange={(e) => set('departmentId', e.target.value || null)}>
              <option value="">{t('monitoring.wholeOrganisation')}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          {t('monitoring.field.unit')}
          <input maxLength={20} className={field} value={form.unit} onChange={(e) => set('unit', e.target.value)} />
        </label>
        <label className={label}>
          {t('monitoring.field.direction')}
          <select className={field} value={form.direction} onChange={(e) => set('direction', e.target.value as 'higher' | 'lower')}>
            <option value="higher">{t('monitoring.direction.higher')}</option>
            <option value="lower">{t('monitoring.direction.lower')}</option>
          </select>
        </label>
        <label className={label}>
          {t('monitoring.field.baselinePeriod')}
          <input type="month" className={field} value={form.baselinePeriod ?? ''} onChange={(e) => set('baselinePeriod', e.target.value || null)} />
        </label>
        <label className={label}>
          {t('monitoring.field.baselineValue')}
          <input type="number" step="any" className={field} value={form.baselineValue ?? ''} onChange={(e) => set('baselineValue', number(e.target.value))} />
        </label>
        <label className={label}>
          {t('monitoring.field.targetPeriod')}
          <input type="month" className={field} value={form.targetPeriod ?? ''} onChange={(e) => set('targetPeriod', e.target.value || null)} />
        </label>
        <label className={label}>
          {t('monitoring.field.targetValue')}
          <input type="number" step="any" className={field} value={form.targetValue ?? ''} onChange={(e) => set('targetValue', number(e.target.value))} />
        </label>
        <label className={label}>
          {t('monitoring.field.weight')}
          <input type="number" min={0} max={100} step={1} className={field} value={form.weight} onChange={(e) => set('weight', Number(e.target.value))} />
        </label>
        <label className={label}>
          {t('monitoring.field.forecastMethod')}
          <select className={field} value={form.forecastMethod} onChange={(e) => set('forecastMethod', e.target.value as 'trend' | 'growth')}>
            <option value="trend">{t('monitoring.method.trend')}</option>
            <option value="growth">{t('monitoring.method.growth')}</option>
          </select>
        </label>
        <p className="text-xs text-gray-600 dark:text-gray-400 sm:col-span-2">{t('monitoring.formHint')}</p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={saving}>{t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  );
};

export default IndicatorForm;
