import Avatar from '../ui/Avatar.jsx';
import { PriorityBadge } from './TaskBadges.jsx';
import { isOverdue, formatDate } from '../../lib/format.js';
import clsx from 'clsx';

export default function TaskCard({ task, onClick, draggableProps = {}, listeners = {}, setNodeRef, style, isDragging }) {
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...draggableProps}
      {...listeners}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onClick?.(); }}
      className={clsx(
        'relative cursor-grab touch-none rounded-xl border border-ink-200 bg-white p-3 text-left shadow-soft transition-all hover:-translate-y-px hover:shadow-lift focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 active:cursor-grabbing dark:border-ink-700 dark:bg-ink-800',
        isDragging && 'opacity-50',
      )}
    >
      <span className={clsx('absolute left-0 top-2 bottom-2 w-1 rounded-full', {
        'bg-red-500': task.priority === 'URGENT', 'bg-orange-500': task.priority === 'HIGH',
        'bg-amber-400': task.priority === 'MEDIUM', 'bg-sky-500': task.priority === 'LOW',
        'bg-ink-200 dark:bg-ink-700': !task.priority || task.priority === 'NONE',
      })} />
      <div className="flex items-start justify-between gap-2 pl-1.5">
        <p className="text-sm font-semibold leading-snug text-ink-800 dark:text-ink-100">{task.title}</p>
        <PriorityBadge priority={task.priority} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 pl-1.5">
        <span className="font-mono text-[11px] text-ink-400">{task.identifier}</span>
        {task.labels?.map(({ label }) => (
          <span key={label.id} className="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ backgroundColor: label.color }}>
            {label.name}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between pl-1.5">
        {task.dueDate ? (
          <span className={clsx('text-xs', isOverdue(task.dueDate, task.status) ? 'font-medium text-red-600' : 'text-ink-500 dark:text-ink-400')}>
            {formatDate(task.dueDate)}
          </span>
        ) : <span />}
        {task.assignee && <Avatar name={task.assignee.name} src={task.assignee.avatarUrl} size="sm" />}
      </div>
    </div>
  );
}
