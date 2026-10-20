import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../features/auth/AuthContext.jsx';
import { api } from '../../lib/api.js';
import Input from '../../components/ui/Input.jsx';
import Select from '../../components/ui/Select.jsx';
import Button from '../../components/ui/Button.jsx';
import { useToast } from '../../components/ui/Toaster.jsx';

const CATEGORIES = {
  'task.assigned': 'When a task is assigned to me',
  'comment.created': 'New comments on watched tasks',
  'comment.mention': 'When I am mentioned',
  'task.dueSoon': 'Task due soon reminders',
  'task.overdue': 'Overdue task reminders',
  'member.role_changed': 'When my workspace role changes',
  'member.invited': 'When I am invited to a workspace',
};

export default function ProfileSettingsPage() {
  const { user, updateUser, setUser } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [profile, setProfile] = useState({ name: user.name, timezone: user.timezone, theme: user.theme });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [deleteAccount, setDeleteAccount] = useState(false);
  const [theme, setTheme] = useState(document.documentElement.classList.contains('dark') ? 'dark' : 'light');

  const { data: prefsData } = useQuery({ queryKey: ['notification-prefs'], queryFn: () => api.get('/notifications/preferences') });
  const prefs = prefsData?.preferences || {};

  const saveProfile = useMutation({
    mutationFn: () => api.patch('/auth/me', profile),
    onSuccess: (d) => { setUser(d.user); toast('Profile saved', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const changePassword = useMutation({
    mutationFn: () => api.post('/auth/change-password', pw),
    onSuccess: () => { setPw({ currentPassword: '', newPassword: '' }); toast('Password changed', 'success'); },
    onError: (e) => toast(e.message, 'error'),
  });

  const savePrefs = useMutation({
    mutationFn: (next) => api.patch('/notifications/preferences', { preferences: next }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notification-prefs'] }),
    onError: (e) => toast(e.message, 'error'),
  });

  const removeAccount = useMutation({
    mutationFn: () => api.delete('/auth/account'),
    onSuccess: () => { window.location.href = '/login'; },
    onError: (e) => toast(e.message, 'error'),
  });

  const applyTheme = (value) => {
    setTheme(value);
    const dark = value === 'dark' || (value === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    updateUser({ theme: value });
  };

  return (
    <div className="max-w-2xl space-y-8">
      <section>
        <h2 className="mb-3 text-base font-semibold">Profile</h2>
        <div className="space-y-3 rounded-xl border border-ink-200 p-4 dark:border-ink-800">
          <Input label="Name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
          <Input label="Email" value={user.email} disabled />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Timezone" value={profile.timezone} onChange={(e) => setProfile({ ...profile, timezone: e.target.value })}>
              {['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'].map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </Select>
            <div>
              <span className="mb-1 block text-sm font-medium text-ink-700 dark:text-ink-300">Theme</span>
              <div className="flex gap-2">
                {['light', 'dark', 'system'].map((t) => (
                  <button key={t} onClick={() => applyTheme(t)} className={`rounded-lg border px-3 py-1.5 text-sm capitalize ${theme === t ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-900/40' : 'border-ink-300 dark:border-ink-700'}`}>{t}</button>
                ))}
              </div>
            </div>
          </div>
          <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>Save profile</Button>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Password</h2>
        <form className="space-y-3 rounded-xl border border-ink-200 p-4 dark:border-ink-800" onSubmit={(e) => { e.preventDefault(); changePassword.mutate(); }}>
          <Input label="Current password" type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <Input label="New password" type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          <Button type="submit" disabled={!pw.currentPassword || pw.newPassword.length < 8 || changePassword.isPending}>Change password</Button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold">Notification preferences</h2>
        <div className="space-y-2 rounded-xl border border-ink-200 p-4 dark:border-ink-800">
          {Object.entries(CATEGORIES).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between text-sm">
              <span>{label}</span>
              <input type="checkbox" checked={prefs[key] !== false} onChange={(e) => savePrefs.mutate({ ...prefs, [key]: e.target.checked })} />
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-base font-semibold text-red-600">Danger zone</h2>
        <div className="space-y-3 rounded-xl border border-red-200 p-4 dark:border-red-900">
          {deleteAccount ? (
            <>
              <p className="text-sm text-red-700 dark:text-red-300">This permanently deletes your account and your memberships. This cannot be undone.</p>
              <div className="flex gap-2">
                <Button variant="danger" onClick={() => removeAccount.mutate()} disabled={removeAccount.isPending}>Yes, delete my account</Button>
                <Button variant="secondary" onClick={() => setDeleteAccount(false)}>Cancel</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-ink-600 dark:text-ink-300">Delete your account and all associated data.</p>
              <Button variant="danger" onClick={() => setDeleteAccount(true)}>Delete account</Button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
