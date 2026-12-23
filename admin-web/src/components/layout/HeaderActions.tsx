/**
 * The header's right side: the notification bell, help, and the account menu.
 *
 * Notifications and help used to be rows of the side menu and the language,
 * theme and sign-out controls sat loose in the header. Here the bell carries
 * the unread count where every page shows it, help is one button away, and the
 * person's own controls fold into the menu behind their name (Header.tsx
 * places this; navigation.ts marks the two sections the header reaches).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, HelpCircle, LogOut, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { notificationService } from '../../services/notification.service';
import LanguageToggle from './LanguageToggle';
import ThemeToggle from './ThemeToggle';

const squareButton =
  'relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800';

/** Two letters for the avatar: the first of the first two names, else of the email. */
export const initialsOf = (name?: string, email?: string) => {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return (words[0] || email || '?').slice(0, 2).toUpperCase();
};

const HeaderActions: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  /**
   * How many things somebody has been told and not read. Failing to load it
   * shows nothing rather than a zero: a count that is wrong is worse than a
   * count that is absent.
   */
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    notificationService
      .unreadCount()
      .then((result) => active && setUnread(result.unread))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  // The menu closes on a click outside it and on Escape, as menus do.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login');
  };

  const firstName = (user?.name || user?.email || '').trim().split(/\s+/)[0];

  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <Link
        to="/notifications"
        className={squareButton}
        aria-label={unread > 0 ? t('header.notificationsUnread', { count: unread }) : t('nav.notifications')}
        title={t('nav.notifications')}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-full bg-red-700 px-1.5 text-center text-xs font-bold leading-5 text-white"
          >
            {unread}
          </span>
        )}
      </Link>
      <Link to="/help" className={squareButton} aria-label={t('header.help')} title={t('header.help')}>
        <HelpCircle className="h-5 w-5" aria-hidden="true" />
      </Link>

      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="account-menu"
          aria-label={t('header.accountMenu', { name: user?.name || user?.email || '' })}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg border border-gray-200 bg-white py-1 pl-1.5 pr-3 text-[15px] font-medium text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800"
        >
          <span
            aria-hidden="true"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-700 text-xs font-bold text-white"
          >
            {initialsOf(user?.name, user?.email)}
          </span>
          <span className="hidden max-w-[10rem] truncate sm:inline" data-testid="header-user">
            {firstName}
          </span>
          <ChevronDown className="h-4 w-4 text-gray-500" aria-hidden="true" />
        </button>

        {open && (
          <div
            id="account-menu"
            className="absolute right-0 top-12 z-50 w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-900"
          >
            <div className="border-b border-gray-100 px-1 pb-3 dark:border-gray-800">
              <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{user?.name || user?.email}</p>
              {user?.roles?.[0] && (
                <p className="text-xs text-gray-600 dark:text-gray-400">{t(`users.roles.${user.roles[0]}`)}</p>
              )}
            </div>
            <Link
              to="/account"
              onClick={() => setOpen(false)}
              className="mt-2 flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-medium text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <UserRound className="h-4 w-4" aria-hidden="true" />
              {t('account.open')}
            </Link>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
              <LanguageToggle />
              <ThemeToggle />
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex min-h-[44px] w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-gray-800 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {t('common.logout')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default HeaderActions;
