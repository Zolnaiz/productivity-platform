/**
 * Text input with label, hint and error. fieldSizeClass/inputFieldClass are reused by Select and Textarea so
 * all fields look the same.
 */
import React, { forwardRef, useId } from 'react';
import { LucideIcon } from 'lucide-react';

export type FieldSize = 'sm' | 'md';

interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: LucideIcon;
  iconPosition?: 'left' | 'right';
  fieldSize?: FieldSize;
}

// Matches the field styling the pages already use, so adopting this component
// does not change how existing forms look. `sm` is for dense contexts such as
// board cards and table rows.
export const fieldSizeClass: Record<FieldSize, string> = {
  sm: 'px-2 py-1 text-xs',
  md: 'px-3 py-[9px] text-sm',
};

export const inputFieldClass =
  'w-full rounded-lg border bg-white transition-colors placeholder:text-gray-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/25 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-400 dark:focus:border-blue-400 dark:focus:ring-blue-400/40';

const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      helperText,
      icon: Icon,
      iconPosition = 'left',
      fieldSize = 'md',
      className = '',
      id,
      type = 'text',
      ...props
    },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id || generatedId;
    const describedById = error ? `${inputId}-error` : helperText ? `${inputId}-helper` : undefined;

    return (
      <div className="w-full">
        {label && (
          // The asterisk sits outside the label element so it does not become
          // part of the field's accessible name; `required` already conveys it.
          <div className="mb-1 flex items-center gap-1">
            <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              {label}
            </label>
            {props.required && (
              <span aria-hidden="true" className="text-red-500">
                *
              </span>
            )}
          </div>
        )}

        <div className="relative">
          {Icon && iconPosition === 'left' && (
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <Icon className="h-4 w-4 text-gray-400" />
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            type={type}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedById}
            className={[
              inputFieldClass,
              fieldSizeClass[fieldSize],
              Icon && iconPosition === 'left' ? 'pl-9' : '',
              Icon && iconPosition === 'right' ? 'pr-9' : '',
              error
                ? 'border-red-500 focus:ring-red-500 dark:border-red-500'
                : 'border-gray-300 dark:border-gray-700',
              props.disabled ? 'cursor-not-allowed bg-gray-100 dark:bg-gray-800' : '',
              className,
            ]
              .filter(Boolean)
              .join(' ')}
            {...props}
          />

          {Icon && iconPosition === 'right' && (
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
              <Icon className="h-4 w-4 text-gray-400" />
            </div>
          )}
        </div>

        {error && (
          <p id={`${inputId}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}

        {helperText && !error && (
          <p id={`${inputId}-helper`} className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {helperText}
          </p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';

export default Input;
