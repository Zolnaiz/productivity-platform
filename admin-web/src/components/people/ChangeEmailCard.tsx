/**
 * Account page: the address a person signs in with and a forgotten password is mailed to. Changing it needs the current
 * password (backend users.service changeEmail), so a device left open cannot be used to take the account.
 */
import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { authService } from '../../services/auth.service';
import Button from '../common/Button';
import Card from '../common/Card';
import Input from '../common/Input';

const ChangeEmailCard: React.FC = () => {
  const { t } = useTranslation();
  const { user, refreshUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await authService.changeEmail({ currentPassword: password, email: email.trim() });
      setEmail('');
      setPassword('');
      toast.success(t('account.emailChanged'));
      // Changed already: a failed re-read only leaves the old address on screen until the next page load.
      await refreshUser().catch(() => undefined);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form onSubmit={save} className="space-y-4">
        <h2 className="text-lg font-medium text-gray-900 dark:text-white">{t('account.email')}</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('account.emailExplain', { email: user?.email ?? '' })}</p>
        <Input label={t('account.newEmail')} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label={t('account.emailPassword')}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-sm text-red-700 dark:text-red-400" role="alert">{error}</p>}
        <Button type="submit" disabled={busy}>{t('account.changeEmail')}</Button>
      </form>
    </Card>
  );
};

export default ChangeEmailCard;
