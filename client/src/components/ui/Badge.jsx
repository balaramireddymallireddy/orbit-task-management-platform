import clsx from 'clsx';

const tones = {
  gray: 'bg-ink-100 text-ink-600 ring-ink-200/70 dark:bg-ink-800 dark:text-ink-300 dark:ring-ink-700',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200/70 dark:bg-brand-950 dark:text-brand-300 dark:ring-brand-800',
  indigo: 'bg-brand-50 text-brand-700 ring-brand-200/70 dark:bg-brand-950 dark:text-brand-300 dark:ring-brand-800',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900',
  red: 'bg-red-50 text-red-700 ring-red-200/70 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900',
  orange: 'bg-orange-50 text-orange-700 ring-orange-200/70 dark:bg-orange-950/50 dark:text-orange-300 dark:ring-orange-900',
  yellow: 'bg-amber-50 text-amber-800 ring-amber-200/70 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200/70 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-900',
};

export default function Badge({ tone = 'gray', className, children }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', tones[tone], className)}>
      {children}
    </span>
  );
}
