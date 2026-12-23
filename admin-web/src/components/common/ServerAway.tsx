/**
 * Shown instead of a page while the server does not answer and the session cannot be restored yet. The person is still
 * signed in, so it says so and waits, rather than sending them to the sign-in page.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import Button from './Button';

const ServerAway: React.FC = () => {
  const { t } = useTranslation();
  const { retrySession } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 dark:bg-gray-900">
      <div
        role="status"
        className="w-full max-w-lg rounded-lg border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-700 dark:bg-gray-800"
      >
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{t('auth.serverAwayTitle')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auth.serverAwayBody')}</p>
        <Button className="mt-5" onClick={() => retrySession()}>
          {t('auth.serverAwayRetry')}
        </Button>
      </div>
    </div>
  );
};

export default ServerAway;
