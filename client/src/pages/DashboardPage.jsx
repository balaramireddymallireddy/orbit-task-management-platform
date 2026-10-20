import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWorkspaces } from '../features/workspaces/WorkspaceContext.jsx';
import { api } from '../lib/api.js';
import PageHeader from '../components/layout/PageHeader.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Button from '../components/ui/Button.jsx';
import Icon from '../components/ui/Icon.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import { useToast } from '../components/ui/Toaster.jsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { statusLabel, priorityMeta, TASK_STATUS_COLORS as STATUS_COLORS, TASK_PRIORITY_COLORS as PRIORITY_COLORS } from '../lib/constants.js';
import { formatDate, relativeTime } from '../lib/format.js';
import clsx from 'clsx';

function StatCard({ label, value, tone = 'brand', icon }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
    red: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
  };
  const valueTones = { brand: 'text-ink-900 dark:text-ink-50', amber: 'text-amber-600 dark:text-amber-400', red: 'text-red-600 dark:text-red-400', emerald: 'text-emerald-600 dark:text-emerald-400', sky: 'text-sky-600 dark:text-sky-400' };
  return (
    <div className="card flex items-center gap-3 p-4 transition-colors hover:border-brand-300/80 dark:hover:border-brand-800">
      <span className={clsx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{label}</p>
        <p className={clsx('mt-1 text-2xl font-bold leading-none tracking-tight', valueTones[tone])}>{value}</p>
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

export default function DashboardPage() {
  const { current, loading: wsLoading } = useWorkspaces();
  const { openTask } = useTaskUI();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await fetch(`/api/v1/reports/export?workspaceId=${current.id}`, { credentials: 'include' });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message || 'Export failed');
      }
      const blob = await res.blob();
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

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', current?.id],
    queryFn: () => api.get(`/reports/dashboard?workspaceId=${current.id}`),
    enabled: !!current,
  });

  const { data: activityData } = useQuery({
    queryKey: ['activity', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/activity?limit=8`),
    enabled: !!current,
  });

  if (wsLoading) return <div className="p-4 sm:p-6"><Skeleton className="h-40 w-full" /></div>;

  if (!current) {
    return (
      <div className="p-4 sm:p-6">
        <EmptyState icon="sparkles" title="No workspace yet" description="Create a workspace to start organizing projects and tasks." action={<CreateWorkspaceButton />} />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError) return <div className="p-4 sm:p-6"><ErrorState title="Could not load dashboard" description={error?.message} onRetry={refetch} /></div>;

  const s = data.summary;
  const statusData = Object.entries(data.byStatus).map(([k, v]) => ({ name: statusLabel(k), key: k, value: v }));
  const priorityData = Object.entries(data.byPriority).map(([k, v]) => ({ name: priorityMeta(k).label, value: v, key: k }));
  const hasTasks = s.total > 0;

  return (
    <div className="pb-8">
      <PageHeader
        title="Dashboard"
        subtitle={`${current.name} · ${data.completionRate}% completion rate`}
        actions={<Button size="sm" variant="secondary" onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</Button>}
      />
      <div className="space-y-4 p-4 sm:space-y-5 sm:p-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
          <StatCard label="Assigned to me" value={s.assigned} tone="brand" icon="check-square" />
          <StatCard label="Created by me" value={s.created} tone="sky" icon="edit" />
          <StatCard label="Due today" value={s.dueToday} tone="amber" icon="clock" />
          <StatCard label="Overdue" value={s.overdue} tone="red" icon="alert" />
          <StatCard label="Completed" value={s.completed} tone="emerald" icon="check" />
        </div>

        {!hasTasks ? (
          <EmptyState icon="inbox" title="No tasks yet" description="Create a project and add your first task to see analytics." />
        ) : (
          <>
            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <Panel title="Tasks by status" subtitle="Distribution across the workflow">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={statusData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                    <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
                    <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {statusData.map((d) => <Cell key={d.key} fill={STATUS_COLORS[d.key]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </Panel>

              <Panel title="Tasks by priority" subtitle="Where the pressure sits">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={priorityData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} label={({ value }) => value}>
                      {priorityData.map((d) => <Cell key={d.key} fill={PRIORITY_COLORS[d.key]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
                  {priorityData.map((d) => (
                    <span key={d.key} className="inline-flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PRIORITY_COLORS[d.key] }} /> {d.name}
                    </span>
                  ))}
                </div>
              </Panel>
            </div>

            <Panel title="Completion trend" subtitle="Tasks completed over the last 14 days">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={data.completionTrend}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} vertical={false} />
                  <XAxis dataKey="date" fontSize={10} tickFormatter={(v) => v.slice(5)} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="#0d9488" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </Panel>

            <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
              <Panel title="Upcoming deadlines" subtitle="Next tasks due" action={<Icon name="calendar" className="h-4 w-4 text-ink-300" />}>
                {data.upcoming.length === 0 ? <p className="py-6 text-center text-sm text-ink-400">Nothing upcoming.</p> : (
                  <ul className="-mx-2 divide-y divide-ink-100 dark:divide-ink-800">
                    {data.upcoming.map((t) => (
                      <li key={t.id}>
                        <button onClick={() => openTask(t.id)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-ink-50 dark:hover:bg-ink-800/60">
                          <span className="h-8 w-1 shrink-0 rounded-full bg-brand-500" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink-800 dark:text-ink-100">{t.title}</span>
                            <span className="font-mono text-[11px] text-ink-400">{t.identifier}</span>
                          </span>
                          <span className="shrink-0 text-xs font-medium text-amber-600">{formatDate(t.dueDate)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel title="Team workload" subtitle="Open tasks per member" action={<Icon name="users" className="h-4 w-4 text-ink-300" />}>
                {data.teamWorkload.length === 0 ? <p className="py-6 text-center text-sm text-ink-400">No assigned tasks.</p> : (
                  <ResponsiveContainer width="100%" height={Math.max(160, data.teamWorkload.length * 40)}>
                    <BarChart data={data.teamWorkload} layout="vertical" margin={{ left: 4, right: 12 }}>
                      <XAxis type="number" allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="name" width={96} fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip cursor={{ fill: 'rgba(13,148,136,0.06)' }} />
                      <Bar dataKey="count" fill="#0d9488" radius={[0, 6, 6, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </Panel>
            </div>

            <Panel title="Recent activity" subtitle="What the team has been doing" action={<Icon name="clock" className="h-4 w-4 text-ink-300" />}>
              <ul className="space-y-1">
                {(activityData?.events || []).map((e) => (
                  <li key={e.id} className="flex items-center gap-2.5 rounded-lg px-1 py-1.5">
                    {e.actor?.name ? <Avatar name={e.actor.name} src={e.actor.avatarUrl} size="xs" /> : <span className="h-5 w-5 rounded-full bg-ink-200 dark:bg-ink-700" />}
                    <span className="text-sm text-ink-600 dark:text-ink-300">
                      <span className="font-medium text-ink-800 dark:text-ink-100">{e.actor?.name}</span> {e.type.replace(/\./g, ' ')}
                    </span>
                    <span className="ml-auto shrink-0 text-xs text-ink-400">{relativeTime(e.createdAt)}</span>
                  </li>
                ))}
                {(activityData?.events || []).length === 0 && <p className="py-4 text-center text-sm text-ink-400">No activity yet.</p>}
              </ul>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}

function CreateWorkspaceButton() {
  const { refresh, setCurrent } = useWorkspaces();
  return (
    <Button onClick={async () => {
      const name = window.prompt('Workspace name');
      if (!name) return;
      const d = await api.post('/workspaces', { name });
      await refresh();
      setCurrent(d.workspace.id);
    }}>Create workspace</Button>
  );
}
