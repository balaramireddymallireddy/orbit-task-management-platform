import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { api } from '../../lib/api.js';
import Input from '../../components/ui/Input.jsx';
import Button from '../../components/ui/Button.jsx';
import Select from '../../components/ui/Select.jsx';
import { ConfirmDialog } from '../../components/ui/Dialog.jsx';
import { useToast } from '../../components/ui/Toaster.jsx';
import { PROJECT_STATUSES, projectStatusLabel } from '../../lib/constants.js';
import { formatDate } from '../../lib/format.js';

export default function WorkspaceSettingsPage() {
  const { current, refresh, setCurrent } = useWorkspaces();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(current?.name || '');
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => { setName(current?.name || ''); }, [current?.id, current?.name]);

  const saveWorkspace = useMutation({
    mutationFn: () => api.patch(`/workspaces/${current.id}`, { name }),
    onSuccess: () => { refresh(); toast('Workspace updated', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const archiveWorkspace = useMutation({
    mutationFn: () => api.post(`/workspaces/${current.id}/archive`),
    onSuccess: async () => { await refresh(); toast('Workspace archived', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const { data: projectsData } = useQuery({
    queryKey: ['projects', current?.id, 'all'],
    queryFn: () => api.get(`/workspaces/${current.id}/projects?includeArchived=true`),
    enabled: !!current,
  });

  const updateProject = useMutation({
    mutationFn: ({ id, body }) => api.patch(`/projects/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); toast('Project updated', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const archiveProject = useMutation({
    mutationFn: (id) => api.delete(`/projects/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); toast('Project archived', 'success'); setConfirmDelete(null); },
    onError: (e) => toast(e.message, 'error'),
  });

  const restoreProject = useMutation({
    mutationFn: (id) => api.post(`/projects/${id}/restore`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); toast('Project restored', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  if (!current) return <p className="text-sm text-ink-400">No workspace selected.</p>;

  return (
    <div className="max-w-3xl space-y-8">
      <section>
        <h2 className="mb-3 text-base font-semibold">Workspace</h2>
        <div className="space-y-3 rounded-xl border border-ink-200 p-4 dark:border-ink-800">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex justify-between">
            <Button onClick={() => saveWorkspace.mutate()} disabled={!name.trim() || saveWorkspace.isPending}>Save</Button>
            {current.role === 'OWNER' && (
              <Button variant="danger" onClick={() => archiveWorkspace.mutate()}>Archive workspace</Button>
            )}
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Projects</h2>
        <div className="overflow-hidden rounded-xl border border-ink-200 dark:border-ink-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-50 text-xs uppercase text-ink-400 dark:bg-ink-900">
              <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Key</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Created</th><th className="px-3 py-2"></th></tr>
            </thead>
            <tbody>
              {(projectsData?.projects || []).map((p) => (
                <tr key={p.id} className="border-t border-ink-100 dark:border-ink-800">
                  <td className="px-3 py-2">{p.name}</td>
                  <td className="px-3 py-2 font-mono text-xs text-ink-400">{p.key}</td>
                  <td className="px-3 py-2">
                    <Select value={p.status} onChange={(e) => updateProject.mutate({ id: p.id, body: { status: e.target.value } })}>
                      {PROJECT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </Select>
                  </td>
                  <td className="px-3 py-2 text-ink-500">{formatDate(p.createdAt)}</td>
                  <td className="px-3 py-2 text-right">
                    {p.archived ? (
                      <button className="text-xs text-brand-600" onClick={() => restoreProject.mutate(p.id)}>Restore</button>
                    ) : (
                      <button className="text-xs text-red-500" onClick={() => setConfirmDelete(p)}>Archive</button>
                    )}
                  </td>
                </tr>
              ))}
              {(projectsData?.projects || []).length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-ink-400">No projects.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => archiveProject.mutate(confirmDelete.id)}
        title="Archive project"
        message={`Archive "${confirmDelete?.name}"? It will be hidden from the sidebar but its tasks are retained.`}
        confirmLabel="Archive"
        loading={archiveProject.isPending}
      />
    </div>
  );
}
