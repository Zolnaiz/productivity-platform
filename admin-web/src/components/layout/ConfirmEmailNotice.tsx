/**
 * Page frame notice for the owner of an organization who has not confirmed their address: a forgotten password can only
 * be mailed there, so a mistyped one has to be found out while they are still signed in. The server says whether to ask
 * (`needsEmailConfirmation`, backend auth.service); nothing is held back meanwhile. The link opens ConfirmEmailPage.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { authService } from '../../services/auth.service';

const ConfirmEmailNotice: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);

  if (!user?.needsEmailConfirmation) return null;

  const resend = async () => {
    setBusy(true);
    try {
      setAnswer(t((await authService.resendEmailConfirmation()) ? 'auth.confirmEmail.sent' : 'auth.confirmEmail.notSent'));
    } catch (failure) {
      setAnswer(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="status"
      className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <span className="min-w-0 flex-1 basis-52">{answer ?? t('auth.confirmEmail.ask', { email: user.email })}</span>
      <button type="button" className="font-medium underline disabled:opacity-60" disabled={busy} onClick={() => void resend()}>
        {t('auth.confirmEmail.resend')}
      </button>
    </div>
  );
};

export default ConfirmEmailNotice;
