/**
 * Titled panel used by every page; shows a Loading spinner while its content loads.
 */
import React from 'react';
import Loading from './Loading';

interface CardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footer?: React.ReactNode;
  loading?: boolean;
}

const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  children,
  actions,
  className = '',
  headerClassName = '',
  bodyClassName = '',
  footer,
  loading = false,
}) => {
  return (
    <div className={`bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 shadow-sm ${className}`}>
      {(title || actions) && (
        /* Buttons that do not fit beside the title (a phone) go under it instead of past the edge of the page. */
        <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700 ${headerClassName}`}>
          <div className="min-w-0 flex-1 basis-52">
            {/* h2: cards are the sections of a page, straight under its h1.
                As h3 every page skipped a level for screen-reader heading lists. */}
            {title && (
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {subtitle}
              </p>
            )}
          </div>
          
          {actions && (
            <div className="flex flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      )}

      <div className={`px-6 py-4 ${bodyClassName}`}>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loading />
          </div>
        ) : (
          children
        )}
      </div>

      {footer && (
        <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 rounded-b-lg">
          {footer}
        </div>
      )}
    </div>
  );
};

export default Card;