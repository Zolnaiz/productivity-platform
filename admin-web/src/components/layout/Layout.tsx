/**
 * Signed-in page frame: Sidebar, the demo's own notice, Header, section tabs, the routed page and Footer.
 */
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DemoStrip from './DemoStrip';
import Header from './Header';
import Sidebar from './Sidebar';
import Footer from './Footer';
import Loading from '../common/Loading';
import NotReadNotice from './NotReadNotice';
import ConfirmEmailNotice from './ConfirmEmailNotice';
import SectionTabs from './SectionTabs';
import { useScreenCount } from '../../utils/telemetry';

const Layout: React.FC = () => {
  const { t } = useTranslation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // The side menu folded to its icons: the page moves over into the room it leaves.
  const [folded, setFolded] = useState(false);
  const { pathname } = useLocation();
  useScreenCount();
  const drawerRef = useRef<HTMLDivElement>(null);

  // A page chosen from the menu is the page the person wants to see. On a
  // phone the drawer stayed over it until it was closed by hand.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Open, the drawer takes the keyboard: focus moves into it, Escape closes
  // it, and focus goes back to the button that opened it.
  useEffect(() => {
    if (!sidebarOpen) return undefined;

    const opener = document.activeElement as HTMLElement | null;
    drawerRef.current?.querySelector<HTMLElement>('button, a[href]')?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      opener?.focus?.();
    };
  }, [sidebarOpen]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Sidebar for mobile */}
      <div
        className={`fixed inset-0 z-50 lg:hidden ${
          sidebarOpen ? 'block' : 'hidden'
        }`}
        onClick={() => setSidebarOpen(false)}
      >
        <div
          className="fixed inset-0 bg-gray-950/70"
          aria-hidden="true"
        />
        <div className="fixed inset-0 flex">
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('common.menu')}
            className="relative flex w-full max-w-xs flex-1 flex-col bg-gray-900 dark:bg-gray-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 right-0 -mr-12 pt-2">
              <button
                type="button"
                className="ml-1 flex h-10 w-10 items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white"
                onClick={() => setSidebarOpen(false)}
              >
                <span className="sr-only">{t('common.closeMenu')}</span>
                <svg
                  className="h-6 w-6 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <Sidebar />
          </div>
        </div>
      </div>

      {/* Static sidebar for desktop. Printing leaves the whole frame out (global.css .no-print): only the page. */}
      <div className={`no-print hidden lg:fixed lg:inset-y-0 lg:flex lg:flex-col ${folded ? 'lg:w-[72px]' : 'lg:w-64'}`}>
        <Sidebar collapsed={folded} onCollapse={setFolded} />
      </div>

      {/* Main content */}
      <div className={`print:pl-0 ${folded ? 'lg:pl-[72px]' : 'lg:pl-64'}`}>
        <DemoStrip />
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="px-4 pb-6 pt-3 sm:px-6 lg:px-8">
          <SectionTabs />
          <NotReadNotice />
          <ConfirmEmailNotice />
          {/* A page still loading keeps the menu and header on screen. */}
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
        <Footer />
      </div>
    </div>
  );
};

export default Layout;