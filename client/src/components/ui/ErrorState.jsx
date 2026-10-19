import Button from './Button.jsx';

export default function ErrorState({ title = 'Something went wrong', description, onRetry }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-900 dark:bg-red-950/40">
      <h3 className="text-sm font-semibold text-red-800 dark:text-red-300">{title}</h3>
      {description && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{description}</p>}
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
