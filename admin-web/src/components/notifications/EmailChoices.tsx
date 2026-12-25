/**
 * Which notifications also come by e-mail (PLAN_V2 §2), on the account page. The inbox always gets everything;
 * e-mail can be turned off per kind, except requests and directives, which must reach the person and are shown
 * ticked and locked. Rules on the server: backend operations/notification-prefs.ts.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { EmailChoice, notificationService } from '../../services/notification.service';
import Card from '../common/Card';

const EmailChoices = () => {
  const { t } = useTranslation();
  const [choices, setChoices] = useState<EmailChoice[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    notificationService.emailChoices().then(setChoices).catch(() => setChoices([]));
  }, []);

  if (choices && !choices.length) return null;

  const change = async (category: string, email: boolean) => {
    setMessage(null);
    const before = choices;
    setChoices((current) => current?.map((row) => (row.category === category ? { ...row, email } : row)) ?? null);
    try {
      setChoices(await notificationService.setEmailChoices({ [category]: email }));
      setMessage({ ok: true, text: t('account.emailChoices.saved') });
    } catch (saveError) {
      // The tick goes back to what the server holds.
      setChoices(before);
      setMessage({ ok: false, text: apiErrorMessage(saveError, t) });
    }
  };

  return (
    <Card loading={!choices}>
      <fieldset className="space-y-3">
        <legend className="text-lg font-medium text-gray-900 dark:text-white">{t('account.emailChoices.title')}</legend>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('account.emailChoices.hint')}</p>
        {choices?.map((row) => (
          <label key={row.category} className="flex items-center gap-3 text-sm text-gray-800 dark:text-gray-200">
            <input type="checkbox" checked={row.email} disabled={row.locked} onChange={(event) => change(row.category, event.target.checked)} />
            <span>
              {t(`account.emailChoices.category.${row.category}`)}
              {row.locked && <span className="ml-2 text-xs text-gray-600 dark:text-gray-400">{t('account.emailChoices.locked')}</span>}
            </span>
          </label>
        ))}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
            {message.text}
          </p>
        )}
      </fieldset>
    </Card>
  );
};

export default EmailChoices;
