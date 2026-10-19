export default function Spinner({ className = '' }) {
  return (
    <span role="status" aria-label="Loading" className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink-300 border-t-brand-600 ${className}`} />
  );
}
