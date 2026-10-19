import clsx from 'clsx';

const variants = {
  primary: 'bg-brand-600 text-white shadow-soft hover:bg-brand-500 active:bg-brand-700',
  secondary: 'bg-white text-ink-700 border border-ink-200 hover:bg-ink-50 dark:bg-ink-900 dark:text-ink-200 dark:border-ink-700 dark:hover:bg-ink-800',
  ghost: 'text-ink-600 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800',
  subtle: 'bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-300 dark:hover:bg-brand-900/60',
  danger: 'bg-red-600 text-white shadow-soft hover:bg-red-500 active:bg-red-700',
  inverse: 'bg-white text-brand-700 hover:bg-brand-50 active:bg-brand-100',
  'ghost-light': 'text-white hover:bg-white/15 active:bg-white/25',
};

const sizes = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
  lg: 'h-11 px-6 text-sm',
  icon: 'h-9 w-9',
};

export default function Button({ as: As = 'button', variant = 'primary', size = 'md', className, children, type, ...props }) {
  const isButton = As === 'button';
  return (
    <As
      {...(isButton ? { type: type || 'button' } : {})}
      className={clsx(
        'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </As>
  );
}
