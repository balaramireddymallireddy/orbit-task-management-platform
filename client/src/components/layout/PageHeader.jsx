export default function PageHeader({ title, subtitle, actions, children }) {
  return (
    <div className="sticky top-0 z-20 border-b border-ink-200/70 bg-white/90 px-4 py-3.5 backdrop-blur-md sm:px-6 dark:border-ink-800 dark:bg-ink-900/90">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold tracking-tight text-ink-900 sm:text-lg dark:text-ink-100">{title}</h1>
          {subtitle && <p className="mt-0.5 truncate text-xs text-ink-500 sm:text-sm dark:text-ink-400">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
