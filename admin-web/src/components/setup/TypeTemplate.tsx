/**
 * "Prepare by organisation type" on the Setup page (PLAN_V2 M11): choose office, restaurant, factory or shop, how many
 * branches, which of the suggested departments; see what would be added; then add it. Only what is missing is ever
 * added - nothing already there changes (backend org-templates.ts). For administrators.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { OrgType, setupService, SetupPreview } from '../../services/setup.service';
import Button from '../common/Button';
import Card from '../common/Card';

const TYPES: OrgType[] = ['office', 'restaurant', 'factory', 'retail'];

const TypeTemplate = () => {
  const { t, i18n } = useTranslation();
  const language: 'mn' | 'en' = i18n.language === 'en' ? 'en' : 'mn';
  const [types, setTypes] = useState<Array<{ type: OrgType; departments: Array<{ mn: string; en: string }> }>>([]);
  const [type, setType] = useState<OrgType>('office');
  const [branches, setBranches] = useState(1);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [preview, setPreview] = useState<SetupPreview | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setupService.types().then(setTypes).catch(() => setTypes([]));
  }, []);

  const departments = types.find((row) => row.type === type)?.departments ?? [];
  const selected = chosen ?? departments.map((_, index) => index);
  const body = { type, branches, departments: selected, language };

  useEffect(() => {
    setPreview(null);
    if (!types.length) return;
    setupService.preview({ type, branches, departments: chosen ?? undefined, language }).then(setPreview).catch(() => setPreview(null));
  }, [type, branches, chosen, language, types.length]);

  if (!types.length) return null;

  const apply = async () => {
    setMessage(null);
    try {
      const { added } = await setupService.apply(body);
      setMessage({ ok: true, text: t('setup.template.added', added) });
      setPreview(await setupService.preview(body));
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  return (
    <Card title={t('setup.template.title')} subtitle={t('setup.template.hint')}>
      <div className="space-y-4 text-sm">
        <div role="radiogroup" aria-label={t('setup.template.type')} className="flex flex-wrap gap-2">
          {TYPES.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={type === key}
              onClick={() => { setType(key); setChosen(null); }}
              className={`rounded-full border px-3 py-1.5 font-medium ${type === key ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900' : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'}`}
            >
              {t(`setup.template.types.${key}`)}
            </button>
          ))}
        </div>
        <label className="block text-gray-700 dark:text-gray-300">
          {t('setup.template.branches')}
          <input type="number" min={1} max={20} className="mt-1 block w-24 rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800" value={branches} onChange={(e) => setBranches(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
        </label>
        <fieldset>
          <legend className="text-gray-700 dark:text-gray-300">{t('setup.template.departments')}</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {departments.map((department, index) => (
              <label key={index} className="inline-flex items-center gap-1 text-gray-800 dark:text-gray-200">
                <input
                  type="checkbox"
                  checked={selected.includes(index)}
                  onChange={(e) => setChosen(e.target.checked ? [...selected, index] : selected.filter((i) => i !== index))}
                />
                {department[language]}
              </label>
            ))}
          </div>
        </fieldset>
        {preview && (
          <div className="rounded-lg bg-gray-50 p-3 text-gray-800 dark:bg-gray-800 dark:text-gray-200" data-testid="setup-preview">
            <div className="font-medium">{t('setup.template.willAdd')}</div>
            <ul className="mt-1 list-inside list-disc">
              <li>{t('setup.template.branchesLine', { count: preview.branches.length, names: preview.branches.join(', ') || '-' })}</li>
              <li>{t('setup.template.departmentsLine', { count: preview.departments.length, names: preview.departments.join(', ') || '-' })}</li>
              <li>{t('setup.template.skillsLine', { count: preview.skills.length })}</li>
              <li>{t('setup.template.positionsLine', { count: preview.positions.length, names: preview.positions.map((p) => p.position).join(', ') || '-' })}</li>
            </ul>
          </div>
        )}
        <Button type="button" onClick={apply}>{t('setup.template.apply')}</Button>
        {message && <p role={message.ok ? 'status' : 'alert'} className={message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}>{message.text}</p>}
      </div>
    </Card>
  );
};

export default TypeTemplate;
