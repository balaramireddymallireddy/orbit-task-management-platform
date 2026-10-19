import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { api } from '../../lib/api.js';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { useToast } from '../ui/Toaster.jsx';
import Drawer from '../ui/Drawer.jsx';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Textarea from '../ui/Textarea.jsx';
import Select from '../ui/Select.jsx';
import Avatar from '../ui/Avatar.jsx';
import Spinner from '../ui/Spinner.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import { ConfirmDialog } from '../ui/Dialog.jsx';
import { StatusBadge, PriorityBadge } from './TaskBadges.jsx';
import TaskComments from './TaskComments.jsx';
import TaskActivity from './TaskActivity.jsx';
import { TASK_STATUSES, TASK_PRIORITIES, TASK_TYPES } from '../../lib/constants.js';
import { formatDate } from '../../lib/format.js';

export default function TaskDrawer() {
  const { openTaskId, closeTask } = useTaskUI();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['task', openTaskId],
    queryFn: () => api.get(`/tasks/${openTaskId}`),
    enabled: !!openTaskId,
  });

  const task = data?.task;

  const { data: membersData } = useQuery({
    queryKey: ['members', task?.project?.workspaceId],
    queryFn: () => api.get(`/workspaces/${task.project.workspaceId}/members`),
    enabled: !!task?.project?.workspaceId,
  });
  const { data: labelsData } = useQuery({
    queryKey: ['labels', task?.project?.workspaceId],
    queryFn: () => api.get(`/workspaces/${task.project.workspaceId}/labels`),
    enabled: !!task?.project?.workspaceId,
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  useEffect(() => {
    if (task) { setTitle(task.title); setDescription(task.description || ''); }
  }, [task?.id]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['task', openTaskId] });
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['project', task?.project?.id] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const patch = useMutation({
    mutationFn: (body) => api.patch(`/tasks/${openTaskId}`, body),
    onSuccess: invalidate,
    onError: (e) => toast(e.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/tasks/${openTaskId}`),
    onSuccess: () => {
      toast('Task deleted', 'success');
      closeTask();
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const duplicate = useMutation({
    mutationFn: () => api.post(`/tasks/${openTaskId}/duplicate`),
    onSuccess: () => { invalidate(); toast('Task duplicated', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const canEdit = task && task.role !== 'GUEST';

  return (
    <Drawer open={!!openTaskId} onClose={closeTask} title="Task details">
      {isLoading && <div className="flex h-full items-center justify-center"><Spinner className="h-8 w-8" /></div>}
      {isError && <div className="p-6"><ErrorState title="Could not load task" description={error?.message} onRetry={refetch} /></div>}
      {task && (
        <div className="flex min-h-full flex-col">
          <div className="flex items-center justify-between border-b border-ink-200 px-5 py-3 dark:border-ink-800">
            <span className="font-mono text-xs text-ink-400">{task.identifier}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => duplicate.mutate()} disabled={!canEdit}>Duplicate</Button>
              <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard?.writeText(window.location.origin + `/tasks/${task.id}`); toast('Link copied', 'success'); }}>Copy link</Button>
              {canEdit && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setConfirmDelete(true)}>Delete</Button>}
              <button onClick={closeTask} aria-label="Close" className="rounded p-1 text-ink-400 hover:bg-ink-100 dark:hover:bg-ink-800">✕</button>
            </div>
          </div>

          <div className="flex-1 space-y-5 px-5 py-4">
            <textarea
              aria-label="Task title"
              className="w-full resize-none rounded-lg border border-transparent bg-transparent text-lg font-semibold text-ink-900 hover:border-ink-200 focus:border-brand-400 focus:outline-none dark:text-ink-100 dark:hover:border-ink-700"
              rows={1}
              value={title}
              disabled={!canEdit}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== task.title && patch.mutate({ title: title.trim() })}
            />

            <div className="grid grid-cols-2 gap-3">
              <Select label="Status" value={task.status} disabled={!canEdit} onChange={(e) => patch.mutate({ status: e.target.value })}>
                {TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
              <Select label="Priority" value={task.priority} disabled={!canEdit} onChange={(e) => patch.mutate({ priority: e.target.value })}>
                {TASK_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
              <Select label="Type" value={task.type} disabled={!canEdit} onChange={(e) => patch.mutate({ type: e.target.value })}>
                {TASK_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
              <Select label="Assignee" value={task.assignee?.id || ''} disabled={!canEdit} onChange={(e) => patch.mutate({ assigneeId: e.target.value || null })}>
                <option value="">Unassigned</option>
                {(membersData?.members || []).map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
              </Select>
              <Input label="Start date" type="date" disabled={!canEdit} value={task.startDate ? task.startDate.slice(0, 10) : ''} onChange={(e) => patch.mutate({ startDate: e.target.value ? new Date(e.target.value).toISOString() : null })} />
              <Input label="Due date" type="date" disabled={!canEdit} value={task.dueDate ? task.dueDate.slice(0, 10) : ''} onChange={(e) => patch.mutate({ dueDate: e.target.value ? new Date(e.target.value).toISOString() : null })} />
              <Input label="Estimate (points)" type="number" min="0" disabled={!canEdit} defaultValue={task.estimate ?? ''} onBlur={(e) => patch.mutate({ estimate: e.target.value ? Number(e.target.value) : null })} />
              <div>
                <span className="mb-1 block text-sm font-medium text-ink-700 dark:text-ink-300">Project</span>
                <p className="truncate py-2 text-sm text-ink-600 dark:text-ink-300">{task.project?.name}</p>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink-700 dark:text-ink-300">Labels</label>
              <div className="flex flex-wrap gap-1.5">
                {(labelsData?.labels || []).map((label) => {
                  const active = task.labels?.some((l) => l.label.id === label.id);
                  return (
                    <button
                      key={label.id}
                      disabled={!canEdit}
                      onClick={() => {
                        const ids = (task.labels || []).map((l) => l.label.id);
                        const next = active ? ids.filter((id) => id !== label.id) : [...ids, label.id];
                        patch.mutate({ labelIds: next });
                      }}
                      className={clsx('rounded-full border px-2.5 py-0.5 text-xs font-medium', active ? 'text-white' : 'text-ink-600 dark:text-ink-300')}
                      style={active ? { backgroundColor: label.color, borderColor: label.color } : { borderColor: '#cbd5e1' }}
                    >
                      {label.name}
                    </button>
                  );
                })}
                {(labelsData?.labels || []).length === 0 && <span className="text-xs text-ink-400">No labels. Create them in workspace settings.</span>}
              </div>
            </div>

            <Textarea
              label="Description"
              rows={5}
              disabled={!canEdit}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onBlur={() => description !== (task.description || '') && patch.mutate({ description })}
              placeholder="Add a more detailed description…"
            />

            {task.parentId && task.parent && (
              <div className="rounded-lg bg-ink-50 p-3 text-sm dark:bg-ink-800">
                <span className="text-ink-500">Subtask of </span>
                <button className="font-medium text-brand-600" onClick={() => { /* open parent */ }}>
                  {task.parent.identifier} · {task.parent.title}
                </button>
              </div>
            )}

            {!task.parentId && (
              <SubtasksSection task={task} canEdit={canEdit} onChanged={invalidate} />
            )}

            {task.blockedBy?.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-semibold text-ink-700 dark:text-ink-300">Blocked by</h3>
                {task.blockedBy.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded border border-ink-200 px-2 py-1 text-sm dark:border-ink-700">
                    <span><span className="font-mono text-xs text-ink-400">{d.blocking.identifier}</span> {d.blocking.title}</span>
                    {canEdit && <button className="text-xs text-red-500" onClick={async () => { await api.delete(`/tasks/${task.id}/dependencies/${d.id}`); invalidate(); }}>Remove</button>}
                  </div>
                ))}
              </div>
            )}

            <TaskComments task={task} onChanged={() => qc.invalidateQueries({ queryKey: ['task', openTaskId] })} />
            <TaskActivity taskId={task.id} />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => remove.mutate()}
        title="Delete task"
        message="This task and its comments will be permanently deleted. This cannot be undone."
        confirmLabel="Delete"
        loading={remove.isPending}
      />
    </Drawer>
  );
}

function SubtasksSection({ task, canEdit, onChanged }) {
  const [newTitle, setNewTitle] = useState('');
  const toast = useToast();
  const add = useMutation({
    mutationFn: () => api.post(`/tasks/${task.id}/subtasks`, { title: newTitle }),
    onSuccess: () => { setNewTitle(''); onChanged(); },
    onError: (e) => toast(e.message, 'error'),
  });
  const done = task.subtasks?.filter((s) => s.status === 'DONE').length || 0;
  const total = task.subtasks?.length || 0;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink-700 dark:text-ink-300">Subtasks {total > 0 && <span className="text-ink-400">({done}/{total})</span>}</h3>
      </div>
      {total > 0 && (
        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-ink-200 dark:bg-ink-700">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
      )}
      <div className="space-y-1">
        {task.subtasks?.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded border border-ink-100 px-2 py-1.5 text-sm dark:border-ink-800">
            <span className={clsx('h-2 w-2 rounded-full', s.status === 'DONE' ? 'bg-emerald-500' : 'bg-ink-300')} />
            <span className="font-mono text-xs text-ink-400">{s.identifier}</span>
            <span className={clsx('flex-1 truncate', s.status === 'DONE' && 'text-ink-400 line-through')}>{s.title}</span>
            {s.assignee && <Avatar name={s.assignee.name} src={s.assignee.avatarUrl} size="xs" />}
          </div>
        ))}
      </div>
      {canEdit && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => { e.preventDefault(); if (newTitle.trim()) add.mutate(); }}
        >
          <Input aria-label="New subtask" placeholder="Add a subtask…" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          <Button size="sm" type="submit" disabled={!newTitle.trim() || add.isPending}>Add</Button>
        </form>
      )}
    </div>
  );
}
