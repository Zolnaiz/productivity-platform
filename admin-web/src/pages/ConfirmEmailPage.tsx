/**
 * /confirm-email/:token - opened from the mail sent at registration (backend auth/confirm-email-mail.ts). It waits for
 * a press rather than confirming by itself: mail scanners open links too, and theirs would vouch for a wrong address.
 */
import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import EntryFrame from '../components/layout/EntryFrame';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { authService } from '../services/auth.service';

const ConfirmEmailPage: React.FC = () => {
  const { t } = useTranslation();
  const { token = '' } = useParams();
  const { isAuthenticated, refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await authService.confirmEmail(token);
      setDone(true);
      // Takes the notice off the pages of whoever is signed in here; it goes at the next sign-in otherwise.
      if (isAuthenticated) await refreshUser().catch(() => undefined);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <EntryFrame>
      <h1 className="page-title">{t('auth.confirmEmail.title')}</h1>
      {done ? (
        <p className="mt-6 text-sm text-green-700 dark:text-green-400" role="status">{t('auth.confirmEmail.done')}</p>
      ) : (
        <>
          <p className="mt-6 text-sm text-gray-600 dark:text-gray-300">{t('auth.confirmEmail.press')}</p>
          {error && <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>}
          <Button className="mt-6" fullWidth type="button" disabled={busy} onClick={() => void confirm()}>
            {t('auth.confirmEmail.confirm')}
          </Button>
        </>
      )}
      <div className="mt-4 text-sm">
        <Link className="text-blue-600 hover:text-blue-700 dark:hover:text-blue-300" to={isAuthenticated ? '/dashboard' : '/login'}>
          {t(isAuthenticated ? 'auth.confirmEmail.toApp' : 'auth.backToLogin')}
        </Link>
      </div>
    </EntryFrame>
  );
};

export default ConfirmEmailPage;
