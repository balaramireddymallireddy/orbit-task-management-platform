import { NavLink } from 'react-router-dom';
import clsx from 'clsx';
import Icon from '../ui/Icon.jsx';

const items = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/my-tasks', label: 'Tasks', icon: 'check-square' },
  { to: '/search', label: 'Search', icon: 'search' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
];

export default function MobileNav() {
  const linkClass = ({ isActive }) => clsx(
    'flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors',
    isActive ? 'text-brand-600 dark:text-brand-300' : 'text-ink-400',
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-ink-200/70 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-ink-800 dark:bg-ink-900/95" aria-label="Mobile navigation">
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} end={it.end} className={linkClass}>
          <Icon name={it.icon} className="h-5 w-5" />
          {it.label}
        </NavLink>
      ))}
    </nav>
  );
}
