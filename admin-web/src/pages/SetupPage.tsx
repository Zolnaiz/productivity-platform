import React from 'react';
import { useTranslation } from 'react-i18next';
import SetupChecklist from '../components/setup/SetupChecklist';
import TypeTemplate from '../components/setup/TypeTemplate';
import { useAuth } from '../contexts/AuthContext';

/** Getting the organization started: a ready start for its type (M11), then every step, done or not. */
const SetupPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('setup.pageTitle')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('setup.pageSubtitle')}</p>
      </div>
      {hasPermission('org:update') && <TypeTemplate />}
      <SetupChecklist />
    </div>
  );
};

export default SetupPage;
