import React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The product's name and the year.
 *
 * It carried links to privacy, terms, help and contact pages that do not
 * exist - four ways off every page to nowhere - and a version and date typed
 * in by hand in June that nothing kept current. They come back when there is
 * something for them to point at.
 */
const Footer: React.FC = () => {
  const { t } = useTranslation();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="no-print">
      <div className="px-4 py-5 sm:px-6 lg:px-8">
        <p className="text-center text-[13px] text-gray-600 dark:text-gray-400 md:text-left">
          © {currentYear} {t('nav.brand')}
        </p>
      </div>
    </footer>
  );
};

export default Footer;
