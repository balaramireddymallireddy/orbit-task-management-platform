import clsx from 'clsx';
export default function Skeleton({ className }) {
  return <div className={clsx('animate-pulse rounded-xl bg-ink-200/70 dark:bg-ink-800', className)} />;
}
