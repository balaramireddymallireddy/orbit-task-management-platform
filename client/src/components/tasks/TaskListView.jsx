import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import TaskRow from './TaskRow.jsx';
import Button from '../ui/Button.jsx';
import { useToast } from '../ui/Toaster.jsx';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import { TASK_STATUSES } from '../../lib/constants.js';
import { StatusBadge, PriorityBadge } from './TaskBadges.jsx';

export default function TaskListView({ project, tasks, members }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { openTask } = useTaskUI();
  const [selected, setSelected] = useState([]);
  const [groupBy, setGroupBy] = useState('none');
  const [sort, setSort] = useState('position');

  const invalidate = () => qc.invalidateQueries({ queryKey: ['tasks', project.id] });

  const bulk = useMutation({
    mutationFn: (body) => api.patch('/tasks/bulk/update', { ids: selected, ...body }),
    onSuccess: () => { setSelected([]); invalidate(); toast('Tasks updated', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const sorted = [...tasks].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title);
    if (sort === 'dueDate') return (a.dueDate || '9') > (b.dueDate || '9') ? 1 : -1;
    if (sort === 'priority') {
      const order = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3, NONE: 4 };
      return order[a.priority] - order[b.priority];
    }
    if (sort === 'createdAt') return new Date(b.createdAt) - new Date(a.createdAt);
    return a.position - b.position;
  });

  const groups = groupBy === 'none'
    ? [{ key: 'all', label: 'All tasks', items: sorted }]
    : groupBy === 'status'
      ? TASK_STATUSES.map((s) => ({ key: s.value, label: s.label, items: sorted.filter((t) => t.status === s.value) }))
      : [
          { key: 'unassigned', label: 'Unassigned', items: sorted.filter((t) => !t.assigneeId) },
          ...members.map((m) => ({ key: m.user.id, label: m.user.name, items: sorted.filter((t) => t.assigneeId === m.user.id) })),
        ];

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select aria-label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} className="rounded-lg border border-ink-300 px-3 py-1.5 text-sm dark:border-ink-700 dark:bg-ink-800">
          <option value="none">No grouping</option>
          <option value="status">Group by status</option>
          <option value="assignee">Group by assignee</option>
        </select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-ink-300 px-3 py-1.5 text-sm dark:border-ink-700 dark:bg-ink-800">
          <option value="position">Sort: manual</option>
          <option value="title">Sort: title</option>
          <option value="dueDate">Sort: due date</option>
          <option value="priority">Sort: priority</option>
          <option value="createdAt">Sort: newest</option>
        </select>
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2 rounded-lg bg-ink-100 px-2 py-1 dark:bg-ink-800">
            <span className="text-sm text-ink-500">{selected.length} selected</span>
            <select aria-label="Bulk status" defaultValue="" onChange={(e) => e.target.value && bulk.mutate({ status: e.target.value })} className="rounded border border-ink-300 px-2 py-1 text-sm dark:border-ink-600 dark:bg-ink-700">
              <option value="">Set status…</option>
              {TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
            <select aria-label="Bulk assignee" defaultValue="" onChange={(e) => e.target.value && bulk.mutate({ assigneeId: e.target.value === 'unassigned' ? null : e.target.value })} className="rounded border border-ink-300 px-2 py-1 text-sm dark:border-ink-600 dark:bg-ink-700">
              <option value="">Assign…</option>
              <option value="unassigned">Unassigned</option>
              {members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-ink-300 p-8 text-center text-sm text-ink-400 dark:border-ink-700">No tasks match your filters.</p>
      ) : (
        groups.filter((g) => g.items.length > 0).map((g) => (
          <div key={g.key} className="mb-4">
            {groupBy !== 'none' && <h3 className="mb-1 px-1 text-xs font-semibold uppercase text-ink-400">{g.label} ({g.items.length})</h3>}
            <ul className="space-y-2 sm:hidden">
              {g.items.map((t) => (
                <li key={t.id}>
                  <button onClick={() => openTask(t.id)} className="card w-full p-3 text-left active:scale-[0.99]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-ink-400">{t.identifier}</span>
                      <span className="ml-auto"><PriorityBadge priority={t.priority} /></span>
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-ink-800 dark:text-ink-100">{t.title}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <StatusBadge status={t.status} />
                      {t.assignee && <span className="ml-auto text-xs text-ink-500">{t.assignee.name}</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-2xl border border-ink-200 bg-white sm:block dark:border-ink-800 dark:bg-ink-900">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-ink-200 text-xs uppercase text-ink-400 dark:border-ink-700">
                    <th className="w-10 px-3 py-2">
                      <input type="checkbox" aria-label="Select all" checked={selected.length === g.items.length && g.items.length > 0} onChange={(e) => setSelected(e.target.checked ? g.items.map((t) => t.id) : [])} />
                    </th>
                    <th className="px-3 py-2">ID</th>
                    <th className="px-3 py-2">Title</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Priority</th>
                    <th className="px-3 py-2">Assignee</th>
                    <th className="px-3 py-2">Due</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((t) => (
                    <TaskRow key={t.id} task={t} selected={selected.includes(t.id)} onToggle={toggle} onClick={() => openTask(t.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
