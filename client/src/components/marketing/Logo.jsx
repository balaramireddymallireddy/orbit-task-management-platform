import { Link } from 'react-router-dom';
import Icon from '../ui/Icon.jsx';

export default function Logo({ light = false, to = '/', showName = true }) {
  return (
    <Link
      to={to}
      aria-label="Orbit home"
      className="flex items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
    >
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${light ? 'bg-white/15 text-white ring-1 ring-white/20' : 'bg-brand-600 text-white'}`}>
        <Icon name="sparkles" className="h-5 w-5" />
      </span>
      {showName && (
        <span className={`text-lg font-semibold tracking-tight ${light ? 'text-white' : 'text-ink-900 dark:text-ink-100'}`}>Orbit</span>
      )}
    </Link>
  );
}
