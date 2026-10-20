import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { api } from '../../lib/api.js';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import Dropdown, { DropdownItem } from '../ui/Dropdown.jsx';
import Button from '../ui/Button.jsx';
import Dialog from '../ui/Dialog.jsx';
import Input from '../ui/Input.jsx';
import { useToast } from '../ui/Toaster.jsx';
import Icon from '../ui/Icon.jsx';

function NewProjectDialog({ open, onClose }) {
  const { current } = useWorkspaces();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', key: '', description: '' });

  const mutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${current.id}/projects`, {
      name: form.name, key: form.key.toUpperCase(), description: form.description || undefined,
    }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['projects', current.id] });
      toast('Project created', 'success');
      onClose();
      setForm({ name: '', key: '', description: '' });
      navigate(`/projects/${d.project.id}`);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  return (
    <Dialog open={open} onClose={onClose} title="Create project"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => mutation.mutate()} disabled={!form.name || form.key.length < 2 || mutation.isPending}>
          {mutation.isPending ? 'Creating…' : 'Create project'}
        </Button></>}>
      <div className="space-y-4">
        <Input label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Website redesign" />
        <Input label="Key" hint="Short prefix used for task IDs, e.g. WEB-12"
          value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) })} placeholder="WEB" />
        <Input label="Description (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </div>
    </Dialog>
  );
}

export default function Sidebar({ open, onClose, mobile = false }) {
  const { workspaces, current, setCurrent, refresh } = useWorkspaces();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [newProject, setNewProject] = useState(false);

  const { data } = useQuery({
    queryKey: ['projects', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/projects`),
    enabled: !!current,
  });
  const projects = data?.projects || [];

  const linkClass = ({ isActive }) => clsx(
    'group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-brand-50 font-semibold text-brand-700 shadow-[inset_2px_0_0] shadow-brand-600 dark:bg-brand-950/70 dark:text-brand-300'
      : 'text-ink-600 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800',
  );

  const body = (
    <>
      <div className="flex items-center justify-between px-3 pt-3">
        <NavLink to="/welcome" title="Orbit home" aria-label="Go to Orbit landing page" className="mb-2 flex items-center gap-2 px-2 py-1">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white"><Icon name="sparkles" className="h-4 w-4" /></span>
          <span className="text-sm font-semibold tracking-tight">Orbit</span>
        </NavLink>
      </div>
      <div className="flex items-center justify-between px-3">
        <Dropdown align="left" trigger={
          <button className="flex min-w-0 items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-ink-100 dark:hover:bg-ink-800">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-soft" style={{ backgroundColor: current?.color || '#6338e4' }}>
              {(current?.name || 'W')[0]?.toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block max-w-[140px] truncate text-sm font-semibold leading-tight">{current?.name || 'Select workspace'}</span>
              <span className="block text-[11px] capitalize text-ink-400">{current?.role?.toLowerCase() || ''}</span>
            </span>
            <Icon name="chevrons" className="h-3.5 w-3.5 shrink-0 text-ink-400" />
          </button>
        }>
          <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-400">Workspaces</p>
          {workspaces.map((w) => (
            <DropdownItem key={w.id} onClick={() => setCurrent(w.id)}>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded" style={{ backgroundColor: w.color }} />
                <span className="truncate">{w.name}</span>
                {w.id === current?.id && <Icon name="check" className="ml-auto h-3.5 w-3.5 text-brand-500" />}
              </span>
            </DropdownItem>
          ))}
          <div className="my-1 border-t border-ink-100 dark:border-ink-800" />
          <DropdownItem onClick={async () => {
            const name = window.prompt('Workspace name');
            if (!name) return;
            try { const d = await api.post('/workspaces', { name }); await refresh(); setCurrent(d.workspace.id); toast('Workspace created', 'success'); }
            catch (e) { toast(e.message, 'error'); }
          }}>
            <span className="flex items-center gap-2 text-brand-600"><Icon name="plus" className="h-3.5 w-3.5" /> New workspace</span>
          </DropdownItem>
        </Dropdown>
        {mobile && (
          <button onClick={onClose} aria-label="Close menu" className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800">
            <Icon name="close" className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4 no-scrollbar">
        <NavLink to="/" end className={linkClass} onClick={mobile ? onClose : undefined}><Icon name="home" className="h-4 w-4" /> Dashboard</NavLink>
        <NavLink to="/reports" className={linkClass} onClick={mobile ? onClose : undefined}><Icon name="chart" className="h-4 w-4" /> Reports</NavLink>
        <NavLink to="/my-tasks" className={linkClass} onClick={mobile ? onClose : undefined}><Icon name="check-square" className="h-4 w-4" /> My Tasks</NavLink>
        <NavLink to="/search" className={linkClass} onClick={mobile ? onClose : undefined}><Icon name="search" className="h-4 w-4" /> Search</NavLink>

        <div className="mt-5 flex items-center justify-between px-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Projects</span>
          <button aria-label="New project" onClick={() => setNewProject(true)} className="rounded-md p-0.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-brand-600 dark:hover:bg-ink-800">
            <Icon name="plus" className="h-3.5 w-3.5" />
          </button>
        </div>
        {projects.length === 0 && <p className="px-3 py-2 text-xs text-ink-400">No projects yet</p>}
        {projects.map((p) => (
          <NavLink key={p.id} to={`/projects/${p.id}`} className={linkClass} onClick={mobile ? onClose : undefined}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ backgroundColor: p.color }} />
            <span className="truncate">{p.name}</span>
          </NavLink>
        ))}

        <div className="mt-5">
          <NavLink to="/settings" className={linkClass} onClick={mobile ? onClose : undefined}><Icon name="settings" className="h-4 w-4" /> Settings</NavLink>
        </div>
      </nav>

      <div className="border-t border-ink-200/70 p-3 dark:border-ink-800">
        <Dropdown align="left" className="w-full" trigger={
          <button className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-ink-100 dark:hover:bg-ink-800">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-xs font-semibold text-white">
              {user?.name?.[0]?.toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium leading-tight">{user?.name}</span>
              <span className="block truncate text-[11px] text-ink-400">{user?.email}</span>
            </span>
            <Icon name="more" className="h-4 w-4 text-ink-400" />
          </button>
        }>
          <DropdownItem onClick={() => { navigate('/settings/profile'); onClose?.(); }}>Profile &amp; preferences</DropdownItem>
          <DropdownItem onClick={async () => { await logout(); navigate('/login'); }}>Sign out</DropdownItem>
        </Dropdown>
      </div>

      <NewProjectDialog open={newProject} onClose={() => setNewProject(false)} />
    </>
  );

  if (mobile) {
    return (
      <div className="fixed inset-0 z-50 lg:hidden">
        <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
        <aside role="dialog" aria-modal="true" aria-label="Navigation" className="relative z-10 flex h-full w-72 max-w-[82vw] animate-slide-in flex-col border-r border-ink-200/70 bg-white dark:border-ink-800 dark:bg-ink-900">
          {body}
        </aside>
      </div>
    );
  }

  return (
    <aside className={clsx('hidden h-full shrink-0 flex-col border-r border-ink-200/70 bg-white/80 backdrop-blur transition-all duration-200 lg:flex dark:border-ink-800 dark:bg-ink-900/80', open ? 'w-[264px]' : 'w-0 overflow-hidden')} aria-label="Primary navigation">
      {body}
    </aside>
  );
}
