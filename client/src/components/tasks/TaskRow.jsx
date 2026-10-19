import Avatar from '../ui/Avatar.jsx';
import { StatusBadge, PriorityBadge } from './TaskBadges.jsx';
import { formatDate, isOverdue } from '../../lib/format.js';
import clsx from 'clsx';

export default function TaskRow({ task, selected, onToggle, onClick }) {
  return (
    <tr className="border-b border-ink-100 hover:bg-ink-50 dark:border-ink-800 dark:hover:bg-ink-800/50">
      <td className="w-10 px-3 py-2">
        <input type="checkbox" aria-label={`Select ${task.identifier}`} checked={selected} onChange={() => onToggle(task.id)} />
      </td>
      <td className="px-3 py-2 font-mono text-xs text-ink-400">{task.identifier}</td>
      <td className="px-3 py-2">
        <button onClick={() => onClick(task)} className="text-left text-sm font-medium text-ink-800 hover:text-brand-600 dark:text-ink-100">
          {task.title}
        </button>
      </td>
      <td className="px-3 py-2"><StatusBadge status={task.status} /></td>
      <td className="px-3 py-2"><PriorityBadge priority={task.priority} /></td>
      <td className="px-3 py-2">
        {task.assignee ? (
          <span className="inline-flex items-center gap-2 text-sm text-ink-600 dark:text-ink-300">
            <Avatar name={task.assignee.name} src={task.assignee.avatarUrl} size="xs" />
            {task.assignee.name}
          </span>
        ) : <span className="text-xs text-ink-400">Unassigned</span>}
      </td>
      <td className={clsx('px-3 py-2 text-sm', isOverdue(task.dueDate, task.status) ? 'font-medium text-red-600' : 'text-ink-500 dark:text-ink-400')}>
        {task.dueDate ? formatDate(task.dueDate) : '—'}
      </td>
    </tr>
  );
}
