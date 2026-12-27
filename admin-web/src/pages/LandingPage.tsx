/**
 * / - public landing page with links to sign in and register.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import BrandMark from '../components/common/BrandMark';

const LandingPage: React.FC = () => {
  const { t } = useTranslation();

  return (
    <main className="min-h-screen bg-gray-900 text-white">
      <section className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-6 py-20">
        <p className="flex items-center gap-3 text-base font-semibold text-white">
          <BrandMark />
          {t('landing.eyebrow')}
        </p>
        <h1 className="mt-4 max-w-4xl text-4xl font-semibold leading-[1.12] tracking-[-0.015em] md:text-[56px]">
          {t('landing.headline')}
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-gray-300">{t('landing.lede')}</p>
        <div className="mt-8 flex gap-3">
          {/* blue-600, as the app's own buttons: white on blue-500 read at 3.7:1. */}
          <Link
            to="/login"
            className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {t('landing.signIn')}
          </Link>
          <Link
            to="/dashboard"
            className="rounded-lg border border-white/20 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            {t('landing.viewDashboard')}
          </Link>
        </div>
        <Link to="/privacy" className="mt-10 text-sm text-gray-400 hover:text-white hover:underline">
          {t('landing.privacy')}
        </Link>
      </section>
    </main>
  );
};

export default LandingPage;
