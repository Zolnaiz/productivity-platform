/**
 * Spinner with an accessible label.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';

interface LoadingProps {
  size?: 'sm' | 'md' | 'lg';
  fullscreen?: boolean;
  text?: string;
}

const Loading: React.FC<LoadingProps> = ({
  size = 'md',
  fullscreen = false,
  text,
}) => {
  const { t } = useTranslation();
  const sizeClasses = {
    sm: 'h-6 w-6 border-2',
    md: 'h-8 w-8 border-2',
    lg: 'h-12 w-12 border-[3px]',
  };

  const spinner = (
    <div className="flex flex-col items-center justify-center" role="status">
      <div
        className={`${sizeClasses[size]} animate-spin rounded-full border-blue-600 dark:border-blue-400 border-t-transparent`}
      />
      {text ? (
        <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">{text}</p>
      ) : (
        <span className="sr-only">{t('common.loading')}</span>
      )}
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 bg-white dark:bg-gray-900 bg-opacity-90 dark:bg-opacity-90 z-50 flex items-center justify-center">
        {spinner}
      </div>
    );
  }

  return spinner;
};

export default Loading;