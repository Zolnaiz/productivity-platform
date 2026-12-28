import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import EntryFrame from '../components/layout/EntryFrame';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services/auth.service';
import { apiErrorMessage } from '../i18n/apiError';

/** Where the link in an invitation email lands: the invitee names themselves and sets a password. */
const AcceptInvitationPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(token ? null : t('auth.inviteMissing'));

  useEffect(() => {
    if (!token) return;
    authService
      .previewInvitation(token)
      .then((invitation) => {
        setEmail(invitation.email);
        // As whoever invited them wrote it; what is already typed stays.
        setFirstName((typed) => typed || invitation.firstName || '');
        setLastName((typed) => typed || invitation.lastName || '');
      })
      .catch((previewError) => setError(apiErrorMessage(previewError, t)));
  }, [token, t]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      await authService.acceptInvitation(token, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password,
      });
      // They have just chosen the password: straight in, and the sign-in page only if that does not work.
      try {
        await login({ email, password });
        navigate('/dashboard', { replace: true });
      } catch {
        setDone(true);
      }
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
        <h1 className="page-title">{t('auth.inviteTitle')}</h1>
        {email && !done && (
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auth.inviteHint', { email })}</p>
        )}

        {done ? (
          <p className="mt-6 text-sm text-green-700 dark:text-green-400" role="status">
            {t('auth.inviteDone')}
          </p>
        ) : (
          <>
            {error && (
              <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">
                {error}
              </p>
            )}
            {email && (
              <>
                <div className="mt-6 space-y-4">
                  <Input
                    label={t('auth.lastName')}
                    autoComplete="family-name"
                    required
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                  />
                  <Input
                    label={t('auth.firstName')}
                    autoComplete="given-name"
                    required
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                  />
                  <Input
                    label={t('auth.password')}
                    type="password"
                    autoComplete="new-password"
                    helperText={t('auth.passwordHint')}
                    required
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
                <Button className="mt-6" fullWidth type="submit" disabled={busy}>
                  {t('auth.acceptInvite')}
                </Button>
              </>
            )}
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

export default AcceptInvitationPage;
