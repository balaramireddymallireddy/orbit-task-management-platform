import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import { useToast } from '../ui/Toaster.jsx';
import Dialog from '../ui/Dialog.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';
import Button from '../ui/Button.jsx';
import { TASK_PRIORITIES, TASK_STATUSES } from '../../lib/constants.js';

export default function QuickCreateDialog({ open, context, onClose }) {
  const { current } = useWorkspaces();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { openTask } = useTaskUI();
  const [form, setForm] = useState({});

  const { data: projectsData } = useQuery({
    queryKey: ['projects', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/projects`),
    enabled: !!current && open,
  });
  const { data: membersData } = useQuery({
    queryKey: ['members', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/members`),
    enabled: !!current && open,
  });

  useEffect(() => {
    if (open) {
      setForm({
        title: '',
        projectId: context?.projectId || null,
        status: context?.status || 'BACKLOG',
        priority: 'NONE',
        assigneeId: '',
        dueDate: '',
      });
    }
  }, [open, context]);

  const projects = projectsData?.projects || [];
  const members = membersData?.members || [];

  const mutation = useMutation({
    mutationFn: () => {
      const pid = form.projectId || projects[0]?.id;
      return api.post(`/projects/${pid}/tasks`, {
        title: form.title,
        status: form.status,
        priority: form.priority,
        assigneeId: form.assigneeId || null,
        dueDate: form.dueDate ? new Date(form.dueDate).toISOString() : null,
      });
    },
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({ queryKey: ['project', form.projectId] });
      toast('Task created', 'success');
      onClose();
      openTask(d.task.id);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const canSubmit = form.title?.trim() && (form.projectId || projects[0]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New task"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => mutation.mutate()} disabled={!canSubmit || mutation.isPending}>
            {mutation.isPending ? 'Creating…' : 'Create task'}
          </Button>
        </>
      }
    >
      {projects.length === 0 ? (
        <div className="text-sm text-ink-500">
          You need a project first.{' '}
          <button className="text-brand-600 underline" onClick={() => { onClose(); navigate('/'); }}>Create one</button>.
        </div>
      ) : (
        <div className="space-y-3">
          <Input label="Title" autoFocus value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="What needs to be done?" />
          <Select
            label="Project"
            value={form.projectId || projects[0]?.id || ''}
            onChange={(e) => setForm({ ...form, projectId: e.target.value })}
          >
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
            <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {TASK_PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select label="Assignee" value={form.assigneeId || ''} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              <option value="">Unassigned</option>
              {members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
            </Select>
            <Input label="Due date" type="date" value={form.dueDate || ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </div>
        </div>
      )}
    </Dialog>
  );
}
