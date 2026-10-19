import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import Dropdown from '../ui/Dropdown.jsx';
import { relativeTime } from '../../lib/format.js';

export default function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications'),
    refetchInterval: 30000,
  });

  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const notifications = data?.notifications || [];
  const unread = data?.unreadCount || 0;

  const handleOpen = async (n) => {
    if (!n.readAt) {
      await api.patch(`/notifications/${n.id}/read`);
      qc.invalidateQueries({ queryKey: ['notifications'] });
    }
    if (n.link) navigate(n.link);
  };

  return (
    <Dropdown
      trigger={
        <button aria-label={`Notifications (${unread} unread)`} className="relative rounded-lg p-2 text-ink-500 hover:bg-ink-100 dark:hover:bg-ink-800">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 01-3.4 0" /></svg>
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      }
    >
      <div className="w-80 max-w-[90vw]">
        <div className="flex items-center justify-between border-b border-ink-100 px-3 py-2 dark:border-ink-700">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 && (
            <button className="text-xs text-brand-600 hover:underline" onClick={() => readAll.mutate()}>Mark all read</button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {notifications.length === 0 && <p className="p-4 text-center text-sm text-ink-400">No notifications</p>}
          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => handleOpen(n)}
              className={`block w-full border-b border-ink-50 px-3 py-2 text-left hover:bg-ink-50 dark:border-ink-800 dark:hover:bg-ink-700 ${!n.readAt ? 'bg-brand-50/50 dark:bg-brand-950/30' : ''}`}
            >
              <p className="text-sm font-medium text-ink-800 dark:text-ink-100">{n.title}</p>
              {n.body && <p className="truncate text-xs text-ink-500 dark:text-ink-400">{n.body}</p>}
              <p className="mt-0.5 text-[11px] text-ink-400">{relativeTime(n.createdAt)}</p>
            </button>
          ))}
        </div>
      </div>
    </Dropdown>
  );
}
