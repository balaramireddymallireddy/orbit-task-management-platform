import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { relativeTime } from '../../lib/format.js';

const describe = (e) => {
  const m = e.metadata || {};
  switch (e.type) {
    case 'task.created': return 'created the task';
    case 'task.moved': return `moved from ${m.from} to ${m.to}`;
    case 'task.deleted': return 'deleted the task';
    case 'comment.created': return 'commented';
    case 'task.updated': {
      const fields = Object.keys(m).filter((k) => k !== 'labels');
      if (m.labels) fields.push('labels');
      return fields.length ? `updated ${fields.join(', ')}` : 'updated the task';
    }
    default: return e.type;
  }
};

export default function TaskActivity({ taskId }) {
  const { data } = useQuery({
    queryKey: ['activity', taskId],
    queryFn: () => api.get(`/tasks/${taskId}/activity`),
  });
  const events = data?.events || [];
  if (!events.length) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-ink-700 dark:text-ink-300">Activity</h3>
      <ul className="space-y-1.5">
        {events.map((e) => (
          <li key={e.id} className="text-sm text-ink-500 dark:text-ink-400">
            <span className="font-medium text-ink-700 dark:text-ink-300">{e.actor?.name}</span> {describe(e)}
            <span className="ml-1 text-xs text-ink-400">{relativeTime(e.createdAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
