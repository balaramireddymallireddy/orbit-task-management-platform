import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useWorkspaces } from '../features/workspaces/WorkspaceContext.jsx';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import { api } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import Input from '../components/ui/Input.jsx';
import Spinner from '../components/ui/Spinner.jsx';

export default function SearchPage() {
  const { current } = useWorkspaces();
  const { openTask } = useTaskUI();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ status: '', priority: '' });

  const { data, isFetching } = useQuery({
    queryKey: ['search-page', q, current?.id],
    queryFn: () => api.get(`/search?q=${encodeURIComponent(q)}${current ? `&workspaceId=${current.id}` : ''}`),
    enabled: q.trim().length >= 2,
  });

  let tasks = data?.tasks || [];
  if (filters.status) tasks = tasks.filter((t) => t.status === filters.status);
  if (filters.priority) tasks = tasks.filter((t) => t.priority === filters.priority);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Search" subtitle="Search across tasks, projects and comments" />
      <div className="flex-1 overflow-auto p-6">
        <div className="mb-4 flex flex-wrap gap-2">
          <div className="min-w-64 flex-1"><Input autoFocus placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
          <select aria-label="Status filter" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className="rounded-lg border border-ink-300 px-3 py-2 text-sm dark:border-ink-700 dark:bg-ink-800">
            <option value="">Any status</option>
            {['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Priority filter" value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })} className="rounded-lg border border-ink-300 px-3 py-2 text-sm dark:border-ink-700 dark:bg-ink-800">
            <option value="">Any priority</option>
            {['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        {q.trim().length < 2 && <p className="text-sm text-ink-400">Type at least two characters to search.</p>}
        {isFetching && <Spinner />}
        {data && (
          <div className="space-y-6">
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase text-ink-400">Tasks ({tasks.length})</h2>
              <div className="space-y-1">
                {tasks.map((t) => (
                  <button key={t.id} onClick={() => openTask(t.id)} className="block w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-left hover:border-brand-300 dark:border-ink-800 dark:bg-ink-900">
                    <span className="font-mono text-xs text-ink-400">{t.identifier}</span> <span className="text-sm text-ink-800 dark:text-ink-100">{t.title}</span>
                    <span className="ml-2 text-xs text-ink-400">{t.project?.name}</span>
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase text-ink-400">Projects ({data.projects?.length || 0})</h2>
              {data.projects?.map((p) => (
                <button key={p.id} onClick={() => navigate(`/projects/${p.id}`)} className="mr-2 mb-2 rounded-lg border border-ink-200 px-3 py-1.5 text-sm hover:border-brand-300 dark:border-ink-800">{p.name}</button>
              ))}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
