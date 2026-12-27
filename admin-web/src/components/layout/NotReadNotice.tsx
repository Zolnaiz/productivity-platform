/**
 * Page frame notice: something on this page could not be read from the server, so an empty list or a zero may not be
 * true. One place for every page (services/unreadData.ts); it goes when the read works or another page is opened.
 */
import React, { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { forgetUnread, hasUnread, onUnreadChange } from '../../services/unreadData';

const NotReadNotice: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const shown = useSyncExternalStore(onUnreadChange, hasUnread);

  useEffect(() => forgetUnread, [pathname]);

  if (!shown) return null;
  return (
    <div
      role="status"
      className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <span className="min-w-0 flex-1 basis-52">{t('common.notRead')}</span>
      <button type="button" className="font-medium underline" onClick={() => window.location.reload()}>
        {t('common.reloadPage')}
      </button>
    </div>
  );
};

export default NotReadNotice;
