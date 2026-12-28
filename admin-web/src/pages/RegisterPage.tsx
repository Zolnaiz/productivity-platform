/**
 * /register - create an organisation and its owner account, and go straight in: the owner has just chosen the
 * password, so they are not asked for it again on the sign-in page.
 */
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import EntryFrame from '../components/layout/EntryFrame';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';

const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { register } = useAuth();
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await register({
        firstName,
        lastName,
        organizationName,
        email,
        phone: phone || undefined,
        password,
      });
      navigate('/dashboard', { replace: true });
    } catch (submitError) {
      setError(apiErrorMessage(submitError, t));
    } finally {
      setLoading(false);
    }
  };

  return (
    <EntryFrame>
      <form
        onSubmit={handleSubmit}
        className="w-full"
      >
        <h1 className="page-title">{t('auth.registerTitle')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('auth.registerSubtitle')}</p>

        <div className="mt-6 space-y-4">
          {/* Asked apart, as an invitation asks them: one field was split by its first space, and took a surname for the name. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('auth.lastName')}
              autoComplete="family-name"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
              required
            />
            <Input
              label={t('auth.firstName')}
              autoComplete="given-name"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              required
            />
          </div>

          <Input
            label={t('auth.organizationName')}
            autoComplete="organization"
            value={organizationName}
            onChange={(event) => setOrganizationName(event.target.value)}
            required
          />

          <Input
            label={t('auth.email')}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <Input
            label={t('auth.phone')}
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />

          <Input
            label={t('auth.password')}
            type="password"
            autoComplete="new-password"
            helperText={t('auth.passwordHint')}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            required
          />
        </div>

        {error && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-400" role="alert">
            {error}
          </p>
        )}

        <Button className="mt-6" fullWidth type="submit" loading={loading} disabled={loading}>
          {loading ? t('auth.creating') : t('auth.createWorkspace')}
        </Button>

        <p className="mt-4 text-center text-sm text-gray-600 dark:text-gray-400">
          {t('auth.alreadyRegistered')}{' '}
          <Link className="text-blue-600 underline hover:text-blue-700 dark:hover:text-blue-300" to="/login">
            {t('auth.signIn')}
          </Link>
        </p>
      </form>
    </EntryFrame>
  );
};

export default RegisterPage;
