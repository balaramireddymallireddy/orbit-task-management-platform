import { Link } from 'react-router-dom';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import NotificationBell from '../notifications/NotificationBell.jsx';
import Button from '../ui/Button.jsx';
import Icon from '../ui/Icon.jsx';

export default function Topbar({ onOpenMobileNav, onSearch }) {
  const { current } = useWorkspaces();
  const { openQuickCreate } = useTaskUI();

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-ink-200/70 bg-white/85 px-3 backdrop-blur-md sm:px-4 dark:border-ink-800 dark:bg-ink-900/85">
      <button onClick={onOpenMobileNav} aria-label="Open menu" className="rounded-xl p-2 text-ink-500 hover:bg-ink-100 lg:hidden dark:hover:bg-ink-800">
        <Icon name="menu" className="h-5 w-5" />
      </button>
      <Link to="/welcome" title="Orbit home" aria-label="Go to Orbit landing page"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition-colors hover:bg-brand-500">
        <Icon name="sparkles" className="h-4 w-4" />
      </Link>

      <button
        onClick={onSearch}
        className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-ink-200 bg-ink-50/80 px-3 text-sm text-ink-400 transition-colors hover:border-ink-300 sm:max-w-md dark:border-ink-700 dark:bg-ink-800/60"
        aria-label="Search"
      >
        <Icon name="search" className="h-4 w-4" />
        <span className="hidden sm:inline">Search tasks, projects…</span>
        <kbd className="ml-auto hidden rounded-md border border-ink-300 px-1.5 py-0.5 text-[10px] font-medium sm:inline dark:border-ink-600">⌘K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-1.5">
        <Button size="sm" className="hidden sm:inline-flex" onClick={() => openQuickCreate(null)} disabled={!current}>
          <Icon name="plus" className="h-4 w-4" /> New task
        </Button>
        <Button size="icon" variant="primary" className="sm:hidden" aria-label="New task" onClick={() => openQuickCreate(null)} disabled={!current}>
          <Icon name="plus" className="h-4 w-4" />
        </Button>
        <NotificationBell />
      </div>
    </header>
  );
}
