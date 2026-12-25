/**
 * What a list is narrowed to, as a row of pills: the board's (TaskFilters) and the 5S areas' (AreaCards). On a phone
 * the row scrolls sideways instead of stacking up.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';

const pillClass = (chosen: boolean) =>
  `min-h-[44px] shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
    chosen
      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-200'
      : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
  }`;

export const PillRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div role="group" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
    {children}
  </div>
);

export const Pill: React.FC<{ chosen: boolean; onClick: () => void; children: React.ReactNode }> = ({ chosen, onClick, children }) => (
  <button type="button" aria-pressed={chosen} className={pillClass(chosen)} onClick={onClick}>
    {children}
  </button>
);

/** A choice among many, drawn as one more pill. */
export const PillSelect: React.FC<{ label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }> = ({
  label,
  value,
  onChange,
  children,
}) => (
  <span className="relative inline-flex shrink-0 items-center">
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={`${pillClass(Boolean(value))} max-w-[240px] appearance-none truncate pr-9`}
    >
      {children}
    </select>
    <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-gray-600 dark:text-gray-400" aria-hidden="true" />
  </span>
);
