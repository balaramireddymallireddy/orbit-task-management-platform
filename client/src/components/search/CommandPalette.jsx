import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useWorkspaces } from '../../features/workspaces/WorkspaceContext.jsx';
import { useTaskUI } from '../../features/tasks/TaskUI.jsx';
import Dialog from '../ui/Dialog.jsx';
import Input from '../ui/Input.jsx';
import Spinner from '../ui/Spinner.jsx';

export default function CommandPalette({ open, onClose }) {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { current } = useWorkspaces();
  const { openTask, openQuickCreate } = useTaskUI();

  useEffect(() => { if (open) setQ(''); }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ['search', q, current?.id],
    queryFn: () => api.get(`/search?q=${encodeURIComponent(q)}${current ? `&workspaceId=${current.id}` : ''}`),
    enabled: open && q.trim().length >= 2,
  });

  if (!open) return null;

  const go = (fn) => { onClose(); fn(); };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="Search">
      <Input
        autoFocus
        placeholder="Search tasks, projects, comments…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Search input"
      />
      <div className="mt-3 max-h-80 overflow-y-auto">
        {q.trim().length < 2 && (
          <div className="space-y-1 text-sm">
            <button className="block w-full rounded px-2 py-1.5 text-left hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => openQuickCreate(null))}>
              Create a new task
            </button>
            <button className="block w-full rounded px-2 py-1.5 text-left hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => navigate('/my-tasks'))}>
              Go to My Tasks
            </button>
            <button className="block w-full rounded px-2 py-1.5 text-left hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => navigate('/'))}>
              Go to Dashboard
            </button>
          </div>
        )}
        {isFetching && <div className="flex justify-center py-4"><Spinner /></div>}
        {data && (
          <div className="space-y-3">
            {data.tasks?.length > 0 && (
              <div>
                <p className="px-2 text-xs font-semibold uppercase text-ink-400">Tasks</p>
                {data.tasks.map((t) => (
                  <button key={t.id} className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => openTask(t.id))}>
                    <span className="font-mono text-xs text-ink-400">{t.identifier}</span> {t.title}
                  </button>
                ))}
              </div>
            )}
            {data.projects?.length > 0 && (
              <div>
                <p className="px-2 text-xs font-semibold uppercase text-ink-400">Projects</p>
                {data.projects.map((p) => (
                  <button key={p.id} className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => navigate(`/projects/${p.id}`))}>
                    {p.name} <span className="font-mono text-xs text-ink-400">{p.key}</span>
                  </button>
                ))}
              </div>
            )}
            {data.comments?.length > 0 && (
              <div>
                <p className="px-2 text-xs font-semibold uppercase text-ink-400">Comments</p>
                {data.comments.map((c) => (
                  <button key={c.id} className="block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => go(() => openTask(c.task.id))}>
                    <span className="line-clamp-1">{c.body}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
