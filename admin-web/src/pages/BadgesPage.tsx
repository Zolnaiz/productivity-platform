/**
 * /badges - the badges the user has earned and how to earn the rest.
 */
import React, { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import { productivityService } from '../services/productivity.service';
import { Badge } from '../types/productivity.types';

const BadgesPage: React.FC = () => {
  const { t } = useTranslation();
  const [badges, setBadges] = useState<Badge[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    productivityService
      .getBadges()
      .then(setBadges)
      .catch(() => setLoadFailed(true));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('badges.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('badges.subtitle')}</p>
      </div>

      {/* A list that failed to load is said so, not shown as an empty one. */}
      {loadFailed && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {t('badges.loadFailed')}
        </p>
      )}

      {badges.length ? (
        <div className="grid gap-4 md:grid-cols-3">
          {badges.map((badge) => (
            <Card key={badge.id}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="font-semibold text-gray-900 dark:text-white">
                    {t(`badges.items.${badge.id}.title`, { defaultValue: badge.title ?? badge.id })}
                  </h2>
                  <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                    {t(`badges.items.${badge.id}.description`, { defaultValue: badge.description ?? '' })}
                  </p>
                  {badge.target !== undefined && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {t('badges.progress', { current: badge.current ?? 0, target: badge.target })}
                    </p>
                  )}
                </div>
                <span
                  className={`w-fit rounded-full px-2 py-0.5 text-xs ${
                    badge.earned ? 'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-200' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                  }`}
                >
                  {badge.earned ? t('badges.earned') : t('badges.locked')}
                </span>
              </div>
            </Card>
          ))}
        </div>
      ) : loadFailed ? null : (
        <EmptyState
          icon={Trophy}
          title={t('badges.emptyTitle')}
          description={t('badges.emptyDescription')}
        />
      )}
    </div>
  );
};

export default BadgesPage;
