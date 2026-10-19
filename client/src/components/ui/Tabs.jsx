import clsx from 'clsx';

export default function Tabs({ tabs, value, onChange, className, variant = 'pill' }) {
  if (variant === 'underline') {
    return (
      <div role="tablist" className={clsx('flex gap-1 overflow-x-auto no-scrollbar', className)}>
        {tabs.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={value === t.value}
            onClick={() => onChange(t.value)}
            className={clsx(
              'relative shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors',
              value === t.value ? 'text-brand-700 dark:text-brand-300' : 'text-ink-500 hover:text-ink-800 dark:hover:text-ink-200',
            )}
          >
            {t.label}
            {value === t.value && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" />}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="tablist" className={clsx('flex gap-1 overflow-x-auto rounded-xl bg-ink-100 p-1 no-scrollbar dark:bg-ink-800', className)}>
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx(
            'shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
            value === t.value ? 'bg-white text-ink-900 shadow-soft dark:bg-ink-700 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
