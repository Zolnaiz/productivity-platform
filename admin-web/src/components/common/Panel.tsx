/**
 * A section of the redesigned screens: a white, rounded box headed by its own h2, with one link or button beside the
 * heading. It adds no padding of its own to what it holds, so a list's rows reach its edges; `padded` does.
 */
import React from 'react';

interface PanelProps {
  /** The heading's id: what names the section to a screen reader, and what a link on the page can point at. */
  id: string;
  title: string;
  action?: React.ReactNode;
  padded?: boolean;
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

const Panel: React.FC<PanelProps> = ({ id, title, action, padded = false, children, className = '', 'data-testid': testId }) => (
  <section
    aria-labelledby={id}
    data-testid={testId}
    className={`rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 ${className}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 pb-3 pt-[18px]">
      <h2 id={id} className="scroll-mt-24 text-[19px] font-semibold text-gray-900 dark:text-white">
        {title}
      </h2>
      {action}
    </div>
    {padded ? <div className="px-5 pb-5">{children}</div> : children}
  </section>
);

export default Panel;
