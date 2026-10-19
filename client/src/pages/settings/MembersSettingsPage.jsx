import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { api } from '../../lib/api.js';
import Input from '../../components/ui/Input.jsx';
import Select from '../../components/ui/Select.jsx';
import Button from '../../components/ui/Button.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog } from '../../components/ui/Dialog.jsx';
import { useToast } from '../../components/ui/Toaster.jsx';
import { ROLE_LABELS } from '../../lib/constants.js';
import { formatDate } from '../../lib/format.js';

export default function MembersSettingsPage() {
  const { current } = useWorkspaces();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('MEMBER');
  const [removing, setRemoving] = useState(null);

  const { data: membersData } = useQuery({
    queryKey: ['members', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/members`),
    enabled: !!current,
  });
  const { data: invitesData } = useQuery({
    queryKey: ['invitations', current?.id],
    queryFn: () => api.get(`/workspaces/${current.id}/invitations`),
    enabled: !!current,
  });

  const invite = useMutation({
    mutationFn: () => api.post(`/workspaces/${current.id}/invitations`, { email, role }),
    onSuccess: (d) => {
      setEmail('');
      qc.invalidateQueries({ queryKey: ['invitations', current.id] });
      toast(`Invitation created. Share this link: ${window.location.origin}/invite/${d.invitation.token}`, 'success', 8000);
    },
    onError: (e) => toast(e.message, 'error'),
  });

  const revoke = useMutation({
    mutationFn: (id) => api.delete(`/workspaces/${current.id}/invitations/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['invitations', current.id] }); toast('Invitation revoked', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const changeRole = useMutation({
    mutationFn: ({ userId, role: r }) => api.patch(`/workspaces/${current.id}/members/${userId}`, { role: r }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['members', current.id] }); toast('Role updated', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const removeMember = useMutation({
    mutationFn: (userId) => api.delete(`/workspaces/${current.id}/members/${userId}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['members', current.id] }); toast('Member removed', 'success'); setRemoving(null); },
    onError: (e) => toast(e.message, 'error'),
  });

  if (!current) return <p className="text-sm text-ink-400">No workspace selected.</p>;
  const canManage = ['OWNER', 'ADMIN'].includes(current.role);

  return (
    <div className="max-w-3xl space-y-8">
      {canManage && (
        <section>
          <h2 className="mb-3 text-base font-semibold">Invite members</h2>
          <form
            className="flex flex-wrap items-end gap-3 rounded-xl border border-ink-200 p-4 dark:border-ink-800"
            onSubmit={(e) => { e.preventDefault(); if (email) invite.mutate(); }}
          >
            <div className="min-w-56 flex-1"><Input label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <Select label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="ADMIN">Admin</option>
              <option value="MEMBER">Member</option>
              <option value="GUEST">Guest</option>
            </Select>
            <Button type="submit" disabled={!email || invite.isPending}>{invite.isPending ? 'Sending…' : 'Create invitation'}</Button>
          </form>
          <p className="mt-2 text-xs text-ink-400">Email delivery is not configured; share the generated invite link with your teammate.</p>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-base font-semibold">Members ({membersData?.members?.length || 0})</h2>
        <div className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-200 dark:divide-ink-800 dark:border-ink-800">
          {(membersData?.members || []).map((m) => (
            <div key={m.id} className="flex items-center gap-3 p-3">
              <Avatar name={m.user.name} src={m.user.avatarUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.user.name} {m.user.id === user.id && <span className="text-xs text-ink-400">(you)</span>}</p>
                <p className="truncate text-xs text-ink-400">{m.user.email}</p>
              </div>
              {canManage && m.role !== 'OWNER' && m.user.id !== user.id ? (
                <>
                  <Select value={m.role} onChange={(e) => changeRole.mutate({ userId: m.user.id, role: e.target.value })} className="w-28">
                    <option value="ADMIN">Admin</option>
                    <option value="MEMBER">Member</option>
                    <option value="GUEST">Guest</option>
                  </Select>
                  <button className="text-xs text-red-500" onClick={() => setRemoving(m)}>Remove</button>
                </>
              ) : (
                <Badge tone={m.role === 'OWNER' ? 'indigo' : 'gray'}>{ROLE_LABELS[m.role]}</Badge>
              )}
            </div>
          ))}
        </div>
      </section>

      {canManage && (invitesData?.invitations?.length || 0) > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold">Pending invitations</h2>
          <div className="space-y-2">
            {invitesData.invitations.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 rounded-lg border border-ink-200 px-3 py-2 text-sm dark:border-ink-800">
                <span className="flex-1 truncate">{inv.email}</span>
                <Badge tone="gray">{ROLE_LABELS[inv.role]}</Badge>
                <span className="text-xs text-ink-400">expires {formatDate(inv.expiresAt)}</span>
                <button
                  className="text-xs text-brand-600"
                  onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/invite/${inv.token}`); toast('Invite link copied', 'success'); }}
                >Copy link</button>
                <button className="text-xs text-red-500" onClick={() => revoke.mutate(inv.id)}>Revoke</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => removeMember.mutate(removing.user.id)}
        title="Remove member"
        message={`Remove ${removing?.user.name} from this workspace?`}
        confirmLabel="Remove"
        loading={removeMember.isPending}
      />
    </div>
  );
}
