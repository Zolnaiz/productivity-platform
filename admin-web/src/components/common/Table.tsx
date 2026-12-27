/**
 * Simple data table driven by a Column list; scrolls horizontally on narrow screens.
 */
import React from 'react';
import { scrollArea } from './scrollArea';

export interface Column<T> {
  key: string;
  header: string;
  /** Custom cell content. Without it the row's `key` field is shown. */
  render?: (item: T) => React.ReactNode;
  className?: string;
  headerClassName?: string;
}

interface TableProps<T> {
  columns: Column<T>[];
  rows: T[];
  /** Stable identity per row. */
  rowKey: (item: T) => string;
  /** Shown in place of the body when there are no rows. */
  empty?: React.ReactNode;
  onRowClick?: (item: T) => void;
  /**
   * Whether the table scrolls sideways in a focusable area. Off for a table
   * kept only for screen readers under a chart: it is not scrolled, and a
   * keyboard stop nobody can see is a trap.
   */
  focusable?: boolean;
}

const isBlank = (value: unknown) => value === null || value === undefined || value === '';

function Table<T>({ columns, rows, rowKey, empty, onRowClick, focusable = true }: TableProps<T>) {
  if (!rows.length && empty) return <>{empty}</>;

  const renderCell = (item: T, column: Column<T>) => {
    if (column.render) return column.render(item);

    // Only genuinely absent values fall back to a dash — 0 is a value.
    const value = (item as Record<string, unknown>)[column.key];
    return isBlank(value) ? '-' : (value as React.ReactNode);
  };

  return (
    <div className={focusable ? scrollArea : undefined} tabIndex={focusable ? 0 : undefined}>
      <table className="w-full text-left text-sm">
        <thead className="bg-gray-50 text-gray-600 dark:bg-gray-900/50 dark:text-gray-300">
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`whitespace-nowrap px-3 py-2.5 text-[13px] font-medium first:rounded-l-md last:rounded-r-md ${column.headerClassName || ''}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr
              key={rowKey(item)}
              onClick={onRowClick ? () => onRowClick(item) : undefined}
              className={`border-b last:border-b-0 dark:border-gray-700 ${
                onRowClick ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/40' : ''
              }`}
            >
              {columns.map((column) => (
                <td key={column.key} className={`px-3 py-3 ${column.className || 'text-gray-600 dark:text-gray-300'}`}>
                  {renderCell(item, column)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default Table;
