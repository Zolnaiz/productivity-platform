/**
 * The rule for giving out work (PLAN_V2 M12): whether a planner is only warned
 * or stopped when somebody is already loaded, and at how many open tasks or
 * what share of their week.
 *
 * Split out of pages/OrganizationPage, which shows it to whoever shapes the
 * organisation (org:update). It reads and saves the rule itself through
 * workloadService; the server enforces it when work is assigned
 * (backend workload.service).
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Card from '../common/Card';
import { apiErrorMessage } from '../../i18n/apiError';
import { AssignmentPolicy, workloadService } from '../../services/workload.service';

const fieldClass = 'mt-1 block rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800';

const AssignmentPolicyCard: React.FC = () => {
  const { t } = useTranslation();
  const [policy, setPolicy] = useState<AssignmentPolicy | null>(null);
  // Saved only when a number was changed: leaving a field untouched writes nothing.
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    workloadService.policy().then(setPolicy).catch(() => undefined);
  }, []);

  const save = async (next: AssignmentPolicy) => {
    setPolicy(next);
    setDirty(false);
    setNote(null);
    try {
      setPolicy(await workloadService.setPolicy(next));
      setNote(t('org.policy.saved'));
    } catch (saveError) {
      // Still unsaved, so leaving the field again tries again.
      setDirty(true);
      setNote(apiErrorMessage(saveError, t));
    }
  };

  // Not shown until the rule is read: a form of defaults would invite saving them over the real one.
  if (!policy) return null;

  const number = (key: 'maxOpen' | 'maxPercent', min: number, max: number) => (
    <input
      type="number"
      min={min}
      max={max}
      className={`${fieldClass} w-24`}
      value={policy[key]}
      onChange={(event) => {
        setPolicy({ ...policy, [key]: Number(event.target.value) });
        setDirty(true);
      }}
      onBlur={() => dirty && save(policy)}
    />
  );

  return (
    <Card title={t('org.policy.title')} subtitle={t('org.policy.hint')}>
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="text-gray-700 dark:text-gray-300">
          {t('org.policy.mode')}
          <select
            className={fieldClass}
            value={policy.mode}
            onChange={(event) => save({ ...policy, mode: event.target.value as AssignmentPolicy['mode'] })}
          >
            <option value="warn">{t('org.policy.warn')}</option>
            <option value="limit">{t('org.policy.limit')}</option>
          </select>
        </label>
        <label className="text-gray-700 dark:text-gray-300">
          {t('org.policy.maxOpen')}
          {number('maxOpen', 1, 50)}
        </label>
        <label className="text-gray-700 dark:text-gray-300">
          {t('org.policy.maxPercent')}
          {number('maxPercent', 50, 300)}
        </label>
        {note && (
          <span role="status" className="text-gray-700 dark:text-gray-300">
            {note}
          </span>
        )}
      </div>
    </Card>
  );
};

export default AssignmentPolicyCard;
