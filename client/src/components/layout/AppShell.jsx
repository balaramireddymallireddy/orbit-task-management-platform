import { useEffect, useState } from 'react';
import { useLocation, Outlet } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';
import MobileNav from './MobileNav.jsx';
import TaskDrawer from '../tasks/TaskDrawer.jsx';
import QuickCreateDialog from '../tasks/QuickCreateDialog.jsx';
import CommandPalette from '../search/CommandPalette.jsx';
import { TaskUIProvider, useTaskUI } from '../../features/tasks/TaskUI.jsx';

function ShellInner() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { quickCreate, closeQuickCreate } = useTaskUI();
  const location = useLocation();

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true); }
      if (e.key === 'Escape') { setPaletteOpen(false); setMobileNav(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { setMobileNav(false); }, [location.pathname]);

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
      >
        Skip to main content
      </a>
      <Sidebar open={sidebarOpen} />
      {mobileNav && <Sidebar mobile onClose={() => setMobileNav(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileNav={() => setMobileNav(true)} onSearch={() => setPaletteOpen(true)} />
        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto pb-16 lg:pb-0">
          <Outlet />
        </main>
      </div>
      <TaskDrawer />
      <QuickCreateDialog open={!!quickCreate} context={quickCreate} onClose={closeQuickCreate} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <MobileNav />
    </div>
  );
}

export default function AppShell() {
  return (
    <TaskUIProvider>
      <ShellInner />
    </TaskUIProvider>
  );
}
