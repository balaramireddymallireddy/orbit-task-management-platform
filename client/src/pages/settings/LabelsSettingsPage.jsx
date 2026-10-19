import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { api } from '../../lib/api.js';
import Input from '../../components/ui/Input.jsx';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../components/ui/Toaster.jsx';

const COLORS = ['#64748b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];

export default function LabelsSettingsPage() {
  const { current } = useWorkspaces();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);

  const { data } = useQuery({
    queryKey: ['labels', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/labels`),
    enabled: !!current,
  });

  const create = useMutation({
    mutationFn: () => api.post(`/workspaces/${current.id}/labels`, { name, color }),
    onSuccess: () => { setName(''); qc.invalidateQueries({ queryKey: ['labels', current.id] }); toast('Label created', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const update = useMutation({
    mutationFn: ({ id, body }) => api.patch(`/labels/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['labels', current.id] }),
    onError: (e) => toast(e.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: (id) => api.delete(`/labels/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['labels', current.id] }); toast('Label deleted', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  if (!current) return <p className="text-sm text-ink-400">No workspace selected.</p>;

  return (
    <div className="max-w-2xl space-y-6">
      <section>
        <h2 className="mb-3 text-base font-semibold">Create label</h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}>
          <div className="min-w-48 flex-1"><Input label="Name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div>
            <span className="mb-1 block text-sm font-medium text-ink-700 dark:text-ink-300">Color</span>
            <div className="flex gap-1">
              {COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full ${color === c ? 'ring-2 ring-offset-2 ring-ink-400' : ''}`} style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
          <Button type="submit" disabled={!name.trim() || create.isPending}>Add label</Button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Labels</h2>
        <div className="space-y-2">
          {(data?.labels || []).map((l) => (
            <div key={l.id} className="flex items-center gap-3 rounded-lg border border-ink-200 px-3 py-2 dark:border-ink-800">
              <span className="h-4 w-4 rounded" style={{ backgroundColor: l.color }} />
              <input className="flex-1 bg-transparent text-sm focus:outline-none" defaultValue={l.name} onBlur={(e) => e.target.value !== l.name && update.mutate({ id: l.id, body: { name: e.target.value } })} aria-label={`Rename ${l.name}`} />
              <div className="flex gap-1">
                {COLORS.map((c) => (
                  <button key={c} aria-label={`Set color ${c}`} onClick={() => update.mutate({ id: l.id, body: { color: c } })} className="h-4 w-4 rounded-full" style={{ backgroundColor: c }} />
                ))}
              </div>
              <button className="text-xs text-red-500" onClick={() => remove.mutate(l.id)}>Delete</button>
            </div>
          ))}
          {(data?.labels || []).length === 0 && <p className="text-sm text-ink-400">No labels yet.</p>}
        </div>
      </section>
    </div>
  );
}
