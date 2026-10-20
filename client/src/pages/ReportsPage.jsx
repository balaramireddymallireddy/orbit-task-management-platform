import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useWorkspaces } from '../features/workspaces/WorkspaceContext.jsx';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import { api } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import Button from '../components/ui/Button.jsx';
import Icon from '../components/ui/Icon.jsx';
import Select from '../components/ui/Select.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { StatusBadge, PriorityBadge } from '../components/tasks/TaskBadges.jsx';
import { useToast } from '../components/ui/Toaster.jsx';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, PieChart, Pie, Cell,
} from 'recharts';
import {
  TASK_STATUSES, TASK_PRIORITIES, TASK_STATUS_COLORS, TASK_PRIORITY_COLORS,
} from '../lib/constants.js';
import { formatDate, isOverdue } from '../lib/format.js';
import clsx from 'clsx';

const RANGE_OPTIONS = [
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' },
];

const TONES = {
  brand: { chip: 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300', value: 'text-ink-900 dark:text-ink-50' },
  sky: { chip: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300', value: 'text-sky-600 dark:text-sky-400' },
  amber: { chip: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300', value: 'text-amber-600 dark:text-amber-400' },
  red: { chip: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300', value: 'text-red-600 dark:text-red-400' },
  emerald: { chip: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300', value: 'text-emerald-600 dark:text-emerald-400' },
};

function MetricCard({ label, value, hint, icon, tone = 'brand' }) {
  return (
    <div className="card flex items-center gap-3 p-4">
      <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TONES[tone].chip)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
        <p className={clsx('mt-1 text-2xl font-bold leading-none tracking-tight', TONES[tone].value)}>{value}</p>
        {hint && <p className="mt-1 text-[11px] text-ink-400">{hint}</p>}
      </div>
    </div>
  );
}

function Panel({ title, subtitle, action, className, children }) {
  return (
    <section className={clsx('card p-4 sm:p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-ink-800 dark:text-ink-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-ink-400">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function TaskTable({ tasks, label, completed = false, emptyText }) {
  if (!tasks.length) return <p className="py-8 text-center text-sm text-ink-400">{emptyText}</p>;

  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
            <th scope="col" className="px-2 pb-2 font-semibold">Task</th>
            <th scope="col" className="px-2 pb-2 font-semibold">Project</th>
            <th scope="col" className="px-2 pb-2 font-semibold">Status</th>
            <th scope="col" className="px-2 pb-2 font-semibold">Priority</th>
            <th scope="col" className="px-2 pb-2 font-semibold">{completed ? 'Completed' : 'Due'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100 dark:divide-ink-800">
          {tasks.map((task) => (
            <tr key={task.id} className="hover:bg-ink-50/70 dark:hover:bg-ink-800/40">
              <td className="px-2 py-2.5">
                <TaskLink task={task} />
              </td>
              <td className="px-2 py-2.5">
                {task.project ? (
                  <Link to={`/projects/${task.project.id}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-600 hover:text-brand-600 dark:text-ink-300">
                    <span className="h-2 w-2 rounded-[3px]" style={{ backgroundColor: task.project.color || '#0d9488' }} />
                    {task.project.name}
                  </Link>
                ) : <span className="text-xs text-ink-400">—</span>}
              </td>
              <td className="px-2 py-2.5"><StatusBadge status={task.status} /></td>
              <td className="px-2 py-2.5"><PriorityBadge priority={task.priority} /></td>
              <td className={clsx('whitespace-nowrap px-2 py-2.5 text-xs', !completed && isOverdue(task.dueDate, task.status) ? 'font-semibold text-red-600 dark:text-red-400' : 'text-ink-500 dark:text-ink-400')}>
                {completed ? formatDate(task.completedAt) : (task.dueDate ? formatDate(task.dueDate) : '—')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskLink({ task }) {
  const { openTask } = useTaskUI();
  return (
    <button onClick={() => openTask(task.id)} className="group block max-w-[260px] text-left">
      <span className="block truncate text-sm font-medium text-ink-800 group-hover:text-brand-600 dark:text-ink-100">{task.title}</span>
      <span className="font-mono text-[11px] text-ink-400">{task.identifier}</span>
    </button>
  );
}

function AttentionList({ projects }) {
  if (!projects.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl bg-emerald-50/60 px-4 py-8 text-center dark:bg-emerald-950/20">
        <Icon name="check" className="h-5 w-5 text-emerald-600" />
        <p className="mt-2 text-sm font-medium text-emerald-800 dark:text-emerald-300">Nothing needs attention</p>
        <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-400/80">No overdue work or projects below 50% completion in this view.</p>
      </div>
    );
  }

  return (
    <ul className="space-y-2">
      {projects.map((project) => (
        <li key={project.id} className="rounded-xl border border-ink-100 p-2.5 dark:border-ink-800">
          <div className="flex items-center justify-between gap-2">
            <Link to={`/projects/${project.id}`} className="min-w-0 truncate text-sm font-medium text-ink-800 hover:text-brand-600 dark:text-ink-100">
              {project.name}
            </Link>
            {project.overdue > 0 ? (
              <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {project.overdue} overdue
              </span>
            ) : (
              <span className="shrink-0 text-[11px] font-medium text-ink-400">{project.completionRate}% complete</span>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800" role="progressbar" aria-label={`${project.name} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={project.completionRate ?? 0}>
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${project.completionRate ?? 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ReportsPage() {
  const { current, loading: wsLoading } = useWorkspaces();
  const toast = useToast();
  const [projectId, setProjectId] = useState('all');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [days, setDays] = useState(30);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setProjectId('all');
  }, [current?.id]);

  const { data: projectData } = useQuery({
    queryKey: ['projects', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/projects`),
    enabled: !!current,
  });
  const projects = projectData?.projects || [];
  const effectiveProjectId = projectId !== 'all' && projects.some((project) => project.id === projectId) ? projectId : 'all';

  const params = new URLSearchParams({ workspaceId: current?.id || '', days: String(days) });
  if (effectiveProjectId !== 'all') params.set('projectId', effectiveProjectId);
  if (status !== 'all') params.set('status', status);
  if (priority !== 'all') params.set('priority', priority);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['reports-overview', current?.id, effectiveProjectId, status, priority, days],
    queryFn: () => api.get(`/reports/overview?${params.toString()}`),
    enabled: !!current,
    placeholderData: (previous, previousQuery) => (
      previousQuery?.queryKey?.[1] === current?.id ? previous : undefined
    ),
  });

  const activeFilters = effectiveProjectId !== 'all' || status !== 'all' || priority !== 'all' || days !== 30;
  const clearFilters = () => {
    setProjectId('all');
    setStatus('all');
    setPriority('all');
    setDays(30);
  };

  const exportCsv = async () => {
    if (!current) return;
    setExporting(true);
    try {
      const query = new URLSearchParams({ workspaceId: current.id });
      if (effectiveProjectId !== 'all') query.set('projectId', effectiveProjectId);
      if (status !== 'all') query.set('status', status);
      if (priority !== 'all') query.set('priority', priority);
      const res = await fetch(`/api/v1/reports/export?${query.toString()}`, { credentials: 'include' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message || 'Export failed');
      }
      const text = await res.text();
      const rows = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
      if (rows.length <= 1) {
        toast('No tasks match these filters, so there is nothing to export.', 'info');
        return;
      }
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `orbit-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setExporting(false);
    }
  };

  if (wsLoading) {
    return <div className="p-4 sm:p-6"><Skeleton className="h-40 w-full" /></div>;
  }

  if (!current) {
    return (
      <div className="p-4 sm:p-6">
        <EmptyState icon="chart" title="No workspace yet" description="Create a workspace with projects and tasks to see reports." />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
        <Skeleton className="h-72 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError) {
    return <div className="p-4 sm:p-6"><ErrorState title="Could not load reports" description={error?.message} onRetry={refetch} /></div>;
  }

  const summary = data.summary;
  const rangeLabel = RANGE_OPTIONS.find((option) => option.value === days)?.label || `Last ${days} days`;
  const statusData = TASK_STATUSES.map(({ value, label }) => ({ key: value, name: label, value: data.byStatus[value] || 0 }));
  const priorityData = TASK_PRIORITIES.map(({ value, label }) => ({ key: value, name: label, value: data.byPriority[value] || 0 }));
  const statusSummary = statusData.map((item) => `${item.name} ${item.value}`).join(', ');
  const prioritySummary = priorityData.map((item) => `${item.name} ${item.value}`).join(', ');
  const completedInRange = data.completionTrend.reduce((sum, day) => sum + day.count, 0);
  const busiestDay = data.completionTrend.reduce((best, day) => (day.count > best.count ? day : best), { date: null, count: 0 });
  const hasTasks = summary.total > 0;
  const completionDisplay = summary.completionRate === null ? '—' : `${summary.completionRate}%`;

  return (
    <div className="pb-8">
      <PageHeader
        title="Reports"
        subtitle={`${current.name} · ${rangeLabel.toLowerCase()}`}
        actions={(
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={exporting} aria-busy={exporting}>
            <Icon name="layers" className="h-3.5 w-3.5" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        )}
      />

      <div className="space-y-4 p-4 sm:space-y-5 sm:p-6">
        <section className="card p-3 sm:p-4" aria-label="Report filters">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Select label="Project" name="report-project" value={effectiveProjectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="all">All projects</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </Select>
            <Select label="Task status" name="report-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              {TASK_STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
            <Select label="Priority" name="report-priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="all">All priorities</option>
              {TASK_PRIORITIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
            <Select label="Completion window" name="report-days" value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
              {RANGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
            <p className="text-xs text-ink-400">
              Metrics, charts and lists use the same project, status and priority filters.
              {isFetching && <span className="ml-2 font-medium text-brand-600">Updating…</span>}
            </p>
            {activeFilters && (
              <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>
            )}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
          <MetricCard label="Total tasks" value={summary.total} hint="In current view" icon="layers" tone="brand" />
          <MetricCard label="Completed" value={summary.completed} hint={summary.completionRate === null ? 'No tasks in view' : `${completionDisplay} completion rate`} icon="check" tone="emerald" />
          <MetricCard label="In progress" value={summary.inProgress} hint="Being worked on" icon="clock" tone="sky" />
          <MetricCard label="Overdue" value={summary.overdue} hint="Past due, not done" icon="alert" tone="red" />
          <MetricCard label="Due soon" value={summary.dueSoon} hint="Next 7 days" icon="calendar" tone="amber" />
          <MetricCard label="Due today" value={summary.dueToday} hint="Not completed" icon="bell" tone="amber" />
        </div>

        {!hasTasks ? (
          <EmptyState
            icon="inbox"
            title="No tasks in this view"
            description={activeFilters ? 'No tasks match the selected project, status and priority. Try widening the filters.' : 'Add tasks to a project to start building reports.'}
            action={activeFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : null}
          />
        ) : (
          <>
            <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
              <Panel
                className="lg:col-span-2"
                title="Completion trend"
                subtitle={`${completedInRange} ${completedInRange === 1 ? 'task' : 'tasks'} completed in the ${rangeLabel.toLowerCase()}`}
                action={<Icon name="chart" className="h-4 w-4 text-ink-300" />}
              >
                <div role="img" aria-label={`Line chart. ${completedInRange} tasks completed over the ${rangeLabel.toLowerCase()}.${busiestDay.date ? ` Busiest day: ${formatDate(busiestDay.date)} with ${busiestDay.count}.` : ''}`}>
                  <ResponsiveContainer width="100%" height={230}>
                    <LineChart data={data.completionTrend}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="date" fontSize={10} tickFormatter={(value) => value.slice(5)} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
                      <Tooltip labelFormatter={(value) => formatDate(value)} />
                      <Line type="monotone" dataKey="count" name="Completed" stroke="#0d9488" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-2 text-xs text-ink-400">
                  {completedInRange === 0
                    ? 'No tasks were completed in this window.'
                    : `Busiest day: ${formatDate(busiestDay.date)} with ${busiestDay.count} completed.`}
                </p>
                <details className="mt-2 text-xs text-ink-500 dark:text-ink-400">
                  <summary className="cursor-pointer font-medium text-brand-600">View daily counts</summary>
                  <div className="mt-2 grid grid-cols-3 gap-x-4 gap-y-1 sm:grid-cols-5">
                    {data.completionTrend.map((day) => (
                      <span key={day.date} className="flex justify-between gap-2"><span>{day.date.slice(5)}</span><span className="font-medium">{day.count}</span></span>
                    ))}
                  </div>
                </details>
              </Panel>

              <Panel title="Needs attention" subtitle="Overdue work or low completion">
                <AttentionList projects={data.attention} />
              </Panel>
            </div>

            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <Panel title="Tasks by status" subtitle={`${summary.total} tasks in the current view`}>
                <div role="img" aria-label={`Bar chart. Tasks by status: ${statusSummary}.`}>
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={statusData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                      <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
                      <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} />
                      <Bar dataKey="value" name="Tasks" radius={[6, 6, 0, 0]} maxBarSize={48}>
                        {statusData.map((item) => <Cell key={item.key} fill={TASK_STATUS_COLORS[item.key]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-ink-500 dark:text-ink-400 sm:grid-cols-3">
                  {statusData.map((item) => (
                    <span key={item.key} className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: TASK_STATUS_COLORS[item.key] }} />{item.name}</span>
                      <span className="font-semibold tabular-nums text-ink-700 dark:text-ink-200">{item.value}</span>
                    </span>
                  ))}
                </div>
              </Panel>

              <Panel title="Tasks by priority" subtitle="Where the pressure sits">
                <div role="img" aria-label={`Donut chart. Tasks by priority: ${prioritySummary}.`}>
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={priorityData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} label={({ value }) => value}>
                        {priorityData.map((item) => <Cell key={item.key} fill={TASK_PRIORITY_COLORS[item.key]} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-ink-500 dark:text-ink-400">
                  {priorityData.map((item) => (
                    <span key={item.key} className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TASK_PRIORITY_COLORS[item.key] }} />
                      {item.name} <span className="font-semibold tabular-nums text-ink-700 dark:text-ink-200">{item.value}</span>
                    </span>
                  ))}
                </div>
              </Panel>
            </div>

            <Panel title="Project progress" subtitle="Completion and overdue work by project">
              {data.projectProgress.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink-400">No active projects in this workspace.</p>
              ) : (
                <ul className="space-y-3">
                  {data.projectProgress.map((project) => (
                    <li key={project.id} className="grid items-center gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_180px]">
                      <div className="flex min-w-0 items-center justify-between gap-3">
                        <Link to={`/projects/${project.id}`} className="inline-flex min-w-0 items-center gap-2 text-sm font-medium text-ink-800 hover:text-brand-600 dark:text-ink-100">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ backgroundColor: project.color || '#0d9488' }} />
                          <span className="truncate">{project.name}</span>
                          <span className="shrink-0 font-mono text-[11px] font-normal text-ink-400">{project.key}</span>
                        </Link>
                        {project.overdue > 0 && (
                          <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">
                            {project.overdue} overdue
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-400">
                          <span>{project.total === 0 ? 'No tasks' : `${project.completed}/${project.total} done`}</span>
                          <span className="font-semibold text-ink-600 dark:text-ink-300">{project.completionRate === null ? '—' : `${project.completionRate}%`}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800" role={project.completionRate === null ? undefined : 'progressbar'} aria-label={`${project.name} completion`} aria-valuemin={project.completionRate === null ? undefined : 0} aria-valuemax={project.completionRate === null ? undefined : 100} aria-valuenow={project.completionRate ?? undefined}>
                          <div className="h-full rounded-full bg-brand-500" style={{ width: `${project.completionRate ?? 0}%` }} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <Panel
                title="Overdue tasks"
                subtitle={data.counts.overdue > data.lists.overdue.length ? `Showing ${data.lists.overdue.length} of ${data.counts.overdue}` : `${data.counts.overdue} in the current view`}
                action={<Icon name="alert" className="h-4 w-4 text-red-400" />}
              >
                <TaskTable tasks={data.lists.overdue} label="Overdue tasks" emptyText="No overdue tasks in this view." />
              </Panel>

              <Panel
                title="Upcoming deadlines"
                subtitle={data.counts.upcoming > data.lists.upcoming.length ? `Showing ${data.lists.upcoming.length} of ${data.counts.upcoming} · next 14 days` : `Next 14 days · ${data.counts.upcoming} tasks`}
                action={<Icon name="calendar" className="h-4 w-4 text-ink-300" />}
              >
                <TaskTable tasks={data.lists.upcoming} label="Upcoming deadlines" emptyText="Nothing due in the next 14 days." />
              </Panel>
            </div>

            <Panel
              title="Recently completed"
              subtitle={data.counts.recentlyCompleted > data.lists.recentlyCompleted.length ? `Showing ${data.lists.recentlyCompleted.length} of ${data.counts.recentlyCompleted} · ${rangeLabel.toLowerCase()}` : `${data.counts.recentlyCompleted} in the ${rangeLabel.toLowerCase()}`}
              action={<Icon name="check" className="h-4 w-4 text-emerald-500" />}
            >
              <TaskTable tasks={data.lists.recentlyCompleted} label="Recently completed tasks" completed emptyText="No tasks completed in this window." />
            </Panel>
          </>
        )}

        <p className="px-1 text-xs text-ink-400">
          CSV export includes every task matching the project, status and priority filters, up to 10,000 rows. The completion window only affects charts and recently completed tasks.
        </p>
      </div>
    </div>
  );
}
