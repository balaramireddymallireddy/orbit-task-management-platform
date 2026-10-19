import { forwardRef } from 'react';
import clsx from 'clsx';

const Input = forwardRef(function Input({ label, error, className, id, hint, ...props }, ref) {
  const inputId = id || props.name;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={clsx(
          'h-10 w-full rounded-xl border bg-white px-3 text-sm text-ink-900 placeholder:text-ink-400 transition-colors focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/15 dark:bg-ink-900 dark:text-ink-100',
          error ? 'border-red-400' : 'border-ink-200 dark:border-ink-700',
          className,
        )}
        {...props}
      />
      {error && <p id={`${inputId}-error`} className="mt-1.5 text-xs font-medium text-red-600">{error}</p>}
      {!error && hint && <p id={`${inputId}-hint`} className="mt-1.5 text-xs text-ink-400">{hint}</p>}
    </div>
  );
});

export default Input;
