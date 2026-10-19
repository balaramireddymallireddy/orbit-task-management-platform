import { useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import Button from '../components/ui/Button.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import Badge from '../components/ui/Badge.jsx';
import KanbanBoard from '../components/boards/KanbanBoard.jsx';
import TaskListView from '../components/tasks/TaskListView.jsx';
import CalendarView from '../components/tasks/CalendarView.jsx';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import { projectStatusLabel } from '../lib/constants.js';
import { formatDate } from '../lib/format.js';

export default function ProjectPage() {
  const { projectId } = useParams();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') || 'board';
  const { openTask, openQuickCreate } = useTaskUI();

  const projectQuery = useQuery({ queryKey: ['project', projectId], queryFn: () => api.get(`/projects/${projectId}`) });
  const tasksQuery = useQuery({ queryKey: ['tasks', projectId], queryFn: () => api.get(`/projects/${projectId}/tasks?limit=200`) });
  const membersQuery = useQuery({
    queryKey: ['members', projectQuery.data?.project?.workspaceId],
    queryFn: () => api.get(`/workspaces/${projectQuery.data.project.workspaceId}/members`),
    enabled: !!projectQuery.data?.project?.workspaceId,
  });

  if (projectQuery.isLoading) return <div className="flex h-full items-center justify-center"><Spinner className="h-8 w-8" /></div>;
  if (projectQuery.isError) return <div className="p-6"><ErrorState title="Could not load project" description={projectQuery.error?.message} onRetry={projectQuery.refetch} /></div>;

  const project = projectQuery.data.project;
  const tasks = tasksQuery.data?.tasks || [];
  const members = membersQuery.data?.members || [];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={<span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ backgroundColor: project.color }} />{project.name}</span>}
        subtitle={`${project.key} · ${projectStatusLabel(project.status)} · ${tasks.length} tasks`}
        actions={
          <>
            <Link to="/settings/workspace" className="text-sm text-ink-500 hover:text-brand-600">Project settings</Link>
            <Button size="sm" onClick={() => openQuickCreate(project.id)}>New task</Button>
          </>
        }
      />
      <div className="border-b border-ink-200/70 bg-white px-2 sm:px-5 dark:border-ink-800 dark:bg-ink-900">
        <Tabs
          value={view}
          onChange={(v) => setParams({ view: v })}
          tabs={[
            { value: 'board', label: 'Board' },
            { value: 'list', label: 'List' },
            { value: 'calendar', label: 'Calendar' },
            { value: 'overview', label: 'Overview' },
          ]}
          variant="underline"
        />
      </div>

      <div className="flex-1 overflow-auto p-4 sm:p-6">
        {tasksQuery.isLoading && <div className="flex justify-center py-10"><Spinner className="h-8 w-8" /></div>}
        {tasksQuery.isError && <ErrorState title="Could not load tasks" description={tasksQuery.error?.message} onRetry={tasksQuery.refetch} />}
        {tasksQuery.isSuccess && (
          <>
            {view === 'board' && <KanbanBoard project={project} tasks={tasks} members={members} />}
            {view === 'list' && <TaskListView project={project} tasks={tasks} members={members} />}
            {view === 'calendar' && <CalendarView tasks={tasks} onOpen={openTask} />}
            {view === 'overview' && <Overview project={project} tasks={tasks} />}
          </>
        )}
      </div>
    </div>
  );
}

function Overview({ project, tasks }) {
  const byStatus = {};
  for (const t of tasks) byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  const done = byStatus.DONE || 0;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="rounded-xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900 lg:col-span-2">
        <h2 className="mb-2 text-sm font-semibold text-ink-700 dark:text-ink-300">Description</h2>
        <p className="whitespace-pre-wrap text-sm text-ink-600 dark:text-ink-300">{project.description || 'No description yet.'}</p>
        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-ink-400">Lead:</span> {project.lead?.name || '—'}</div>
          <div><span className="text-ink-400">Start:</span> {project.startDate ? formatDate(project.startDate) : '—'}</div>
          <div><span className="text-ink-400">Target:</span> {project.targetDate ? formatDate(project.targetDate) : '—'}</div>
          <div><span className="text-ink-400">Status:</span> {projectStatusLabel(project.status)}</div>
        </div>
      </div>
      <div className="rounded-xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
        <h2 className="mb-2 text-sm font-semibold text-ink-700 dark:text-ink-300">Progress</h2>
        <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-ink-200 dark:bg-ink-700">
          <div className="h-full bg-emerald-500" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-sm text-ink-500">{progress}% complete ({done}/{tasks.length})</p>
        <div className="mt-4 space-y-1.5">
          {Object.entries(byStatus).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between text-sm"><span className="text-ink-500">{k.replace('_', ' ')}</span><Badge tone="indigo">{v}</Badge></div>
          ))}
        </div>
      </div>
    </div>
  );
}
