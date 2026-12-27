/**
 * "Take the data away" on /settings: the organization's whole record as one ZIP, for its owner
 * (organization:export; backend operations/organization-export.ts decides what is in it). It says what is left
 * out, so nobody looks for the notes in the file or worries that theirs are.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import { organizationExportService } from '../../services/organizationExport.service';

type State = 'idle' | 'running' | 'done' | 'failed';

const OrganizationExport: React.FC = () => {
  const { t } = useTranslation();
  const [state, setState] = useState<State>('idle');

  const run = async () => {
    setState('running');
    try {
      await organizationExportService.download();
      setState('done');
    } catch {
      setState('failed');
    }
  };

  return (
    <Card title={t('settings.export.title')}>
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('settings.export.hint')}</p>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('settings.export.leftOut')}</p>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button onClick={run} type="button" variant="outline" disabled={state === 'running'}>
          {state === 'running' ? t('settings.export.running') : t('settings.export.run')}
        </Button>
        {state === 'done' && (
          <span role="status" className="text-sm text-green-700 dark:text-green-400">
            {t('settings.export.done')}
          </span>
        )}
        {state === 'failed' && (
          <span role="alert" className="text-sm text-red-700 dark:text-red-400">
            {t('settings.export.failed')}
          </span>
        )}
      </div>
    </Card>
  );
};

export default OrganizationExport;
