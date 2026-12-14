/**
 * /pomodoro - focus timer; finished sessions are saved.
 */
import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import Input from '../components/common/Input';
import { productivityService } from '../services/productivity.service';
import { FocusSession } from '../types/productivity.types';
import { localDay } from '../utils/localDay';
import { useSaveFailure } from '../hooks/useSaveFailure';

const PomodoroPage: React.FC = () => {
  const { t } = useTranslation();
  const saveFailed = useSaveFailure();
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState({ title: '', minutes: '25' });
  // While a session is on its way: a second press would record it twice.
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    productivityService
      .getFocusSessions()
      .then(setSessions)
      .catch(() => setLoadFailed(true));
  }, []);

  const createSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !draft.title.trim()) return;
    setSaving(true);
    let session: Awaited<ReturnType<typeof productivityService.createFocusSession>>;
    try {
      session = await productivityService.createFocusSession({
        title: draft.title,
        minutes: Number(draft.minutes || 25),
        date: localDay(),
      });
    } catch (error) {
      saveFailed(error);
      return;
    } finally {
      setSaving(false);
    }
    setSessions((current) => [session, ...current]);
    setDraft({ title: '', minutes: '25' });
  };

  const totalMinutes = sessions.reduce((sum, session) => sum + session.minutes, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('pomodoro.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {t('pomodoro.subtitleLong')}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="text-sm text-gray-500">{t('pomodoro.focusSessions')}</div>
          <div className="mt-2 text-3xl font-semibold">{sessions.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-500">{t('pomodoro.focusMinutes')}</div>
          <div className="mt-2 text-3xl font-semibold">{totalMinutes}</div>
        </Card>
      </div>

      <Card title={t('pomodoro.logSession')}>
        <form onSubmit={createSession} className="grid items-end gap-3 md:grid-cols-3">
          <Input
            className="md:col-span-2"
            label={t('pomodoro.whatDidYouFocusOn')}
            placeholder={t('pomodoro.whatDidYouFocusOn')}
            value={draft.title}
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
          />
          <div className="flex items-end gap-3">
            <Input
              className="w-24"
              label={t('pomodoro.minutes')}
              type="number"
              value={draft.minutes}
              onChange={(event) => setDraft((current) => ({ ...current, minutes: event.target.value }))}
            />
            <Button className="flex-1" type="submit" loading={saving}>
              {t('pomodoro.add')}
            </Button>
          </div>
        </form>
      </Card>

      <Card title={t('pomodoro.sessions')}>
        <div className="space-y-3">
          {/* A list that failed to load is said so, not shown as an empty one. */}
          {loadFailed && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-300">
              {t('pomodoro.loadFailed')}
            </p>
          )}
          {sessions.length ? (
            sessions.map((session) => (
              <div key={session.id} className="flex items-center justify-between rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                <div>
                  <div className="font-medium text-gray-900 dark:text-white">{session.title}</div>
                  <div className="text-sm text-gray-500">{session.date}</div>
                </div>
                <div className="font-semibold text-blue-600">{session.minutes}m</div>
              </div>
            ))
          ) : loadFailed ? null : (
            <EmptyState
              icon={Timer}
              title={t('pomodoro.emptyTitle')}
              description={t('pomodoro.emptyDescription')}
            />
          )}
        </div>
      </Card>
    </div>
  );
};

export default PomodoroPage;
