/**
 * /reset-password/:token - set a new password from a one-time reset link.
 */
import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import EntryFrame from '../components/layout/EntryFrame';
import { authService } from '../services/auth.service';
import { apiErrorMessage } from '../i18n/apiError';

const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const { token = '' } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError(t('auth.passwordMismatch'));
      return;
    }

    setBusy(true);
    try {
      await authService.resetPassword({ token, password });
      setDone(true);
    } catch (submitError) {
      setError(apiErrorMessage(submitError, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <EntryFrame>
      <form
        onSubmit={handleSubmit}
        className="w-full"
      >
        <h1 className="page-title">{t('auth.resetTitle')}</h1>

        {done ? (
          <p className="mt-6 text-sm text-green-700 dark:text-green-400" role="status">
            {t('auth.resetDone')}
          </p>
        ) : (
          <>
            <div className="mt-6 space-y-4">
              <Input
                label={t('auth.newPassword')}
                type="password"
                autoComplete="new-password"
                helperText={t('auth.passwordHint')}
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <Input
                label={t('auth.confirmPassword')}
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            {error && (
              <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">
                {error}
              </p>
            )}
            <Button className="mt-6" fullWidth type="submit" disabled={busy}>
              {t('auth.savePassword')}
            </Button>
          </>
        )}

        <div className="mt-4 text-sm">
          <Link className="text-blue-600 hover:text-blue-700 dark:hover:text-blue-300" to="/login">
            {t('auth.backToLogin')}
          </Link>
        </div>
      </form>
    </EntryFrame>
  );
};

export default ResetPasswordPage;
