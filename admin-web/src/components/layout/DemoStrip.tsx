/**
 * One line above every page of the demo workspace (Layout): what is shown are samples. It is part of the page and is
 * printed with it, so a picture or a printed report of the demo is never taken for an organization's own figures.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { isDemoMode } from '../../services/api';

const DemoStrip: React.FC = () => {
  const { t } = useTranslation();
  if (!isDemoMode()) return null;
  return (
    <p
      data-testid="demo-strip"
      className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <strong className="font-semibold">{t('demo.name')}</strong> · {t('demo.about')}
    </p>
  );
};

export default DemoStrip;
