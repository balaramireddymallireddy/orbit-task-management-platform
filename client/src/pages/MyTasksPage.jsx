import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWorkspaces } from '../features/workspaces/WorkspaceContext.jsx';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import { api } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import { StatusBadge, PriorityBadge } from '../components/tasks/TaskBadges.jsx';
import { formatDate, isOverdue } from '../lib/format.js';
import clsx from 'clsx';

export default function MyTasksPage() {
  const { current } = useWorkspaces();
  const { user } = useAuth();
  const { openTask } = useTaskUI();
  const [scope, setScope] = useState('assigned');

  const queryParam = scope === 'assigned' ? `assigneeId=${user.id}` : scope === 'overdue' ? 'overdue=true' : '';
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-tasks', current?.id, scope],
    queryFn: () => api.get(`/tasks?workspaceId=${current.id}&limit=200${queryParam ? `&${queryParam}` : ''}`),
    enabled: !!current,
  });

  if (!current) return <div className="p-6"><EmptyState title="No workspace" description="Create a workspace to view your tasks." /></div>;

  let tasks = data?.tasks || [];
  if (scope === 'created') tasks = tasks.filter((t) => t.creator.id === user.id);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="My Tasks" subtitle={current.name} />
      <div className="border-b border-ink-200/70 bg-white px-4 py-2 sm:px-6 dark:border-ink-800 dark:bg-ink-900">
        <Tabs
          value={scope}
          onChange={setScope}
          tabs={[
            { value: 'assigned', label: 'Assigned to me' },
            { value: 'created', label: 'Created by me' },
            { value: 'overdue', label: 'Overdue' },
            { value: 'all', label: 'All tasks' },
          ]}
        />
      </div>
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        {isLoading && <div className="flex justify-center py-10"><Spinner className="h-8 w-8" /></div>}
        {isError && <ErrorState title="Could not load tasks" description={error?.message} onRetry={refetch} />}
        {!isLoading && !isError && tasks.length === 0 && <EmptyState icon="inbox" title="Nothing here" description="No tasks match this view." />}

        {tasks.length > 0 && (
          <>
            {/* Mobile cards */}
            <ul className="space-y-2 sm:hidden">
              {tasks.map((t) => (
                <li key={t.id}>
                  <button onClick={() => openTask(t.id)} className="card w-full p-3 text-left active:scale-[0.99]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-ink-400">{t.identifier}</span>
                      <span className="ml-auto text-xs">
                        {t.dueDate ? <span className={isOverdue(t.dueDate, t.status) ? 'font-medium text-red-600' : 'text-ink-500'}>{formatDate(t.dueDate)}</span> : null}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-ink-800 dark:text-ink-100">{t.title}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <StatusBadge status={t.status} />
                      <PriorityBadge priority={t.priority} />
                      {t.assignee && <span className="ml-auto"><Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="xs" /></span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-hidden rounded-2xl border border-ink-200 bg-white sm:block dark:border-ink-800 dark:bg-ink-900">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-ink-200 text-xs uppercase text-ink-400 dark:border-ink-700">
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Title</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2">Due</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t) => (
                    <tr key={t.id} className="cursor-pointer border-b border-ink-100 transition-colors last:border-0 hover:bg-ink-50 dark:border-ink-800 dark:hover:bg-ink-800/50" onClick={() => openTask(t.id)}>
                      <td className="px-3 py-2 font-mono text-xs text-ink-400">{t.identifier}</td>
                      <td className="px-3 py-2 text-sm text-ink-800 dark:text-ink-100">{t.title}</td>
                      <td className="px-3 py-2"><StatusBadge status={t.status} /></td>
                      <td className="px-3 py-2"><PriorityBadge priority={t.priority} /></td>
                      <td className={clsx('px-3 py-2 text-sm', isOverdue(t.dueDate, t.status) ? 'font-medium text-red-600' : 'text-ink-500')}>{t.dueDate ? formatDate(t.dueDate) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
