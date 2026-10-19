import { NavLink, Outlet } from 'react-router-dom';
import clsx from 'clsx';
import PageHeader from '../../components/layout/PageHeader.jsx';

const links = [
  { to: '/settings/workspace', label: 'Workspace' },
  { to: '/settings/members', label: 'Members' },
  { to: '/settings/labels', label: 'Labels' },
  { to: '/settings/profile', label: 'Profile' },
];

export default function SettingsLayout() {
  const link = ({ isActive }) => clsx(
    'shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors',
    isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/70 dark:text-brand-300' : 'text-ink-600 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800',
  );
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-ink-200/70 p-3 no-scrollbar md:w-60 md:flex-col md:border-b-0 md:border-r md:p-4 dark:border-ink-800">
          {links.map((l) => <NavLink key={l.to} to={l.to} className={link}>{l.label}</NavLink>)}
        </nav>
        <div className="min-w-0 flex-1 overflow-auto p-4 sm:p-6"><Outlet /></div>
      </div>
    </div>
  );
}
