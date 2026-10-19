import Badge from '../ui/Badge.jsx';
import { priorityMeta, statusLabel, typeLabel } from '../../lib/constants.js';

const statusTone = {
  BACKLOG: 'gray',
  TODO: 'blue',
  IN_PROGRESS: 'indigo',
  IN_REVIEW: 'yellow',
  DONE: 'green',
};

export function StatusBadge({ status }) {
  return <Badge tone={statusTone[status] || 'gray'}>{statusLabel(status)}</Badge>;
}

export function PriorityBadge({ priority }) {
  const meta = priorityMeta(priority);
  const tone = { URGENT: 'red', HIGH: 'orange', MEDIUM: 'yellow', LOW: 'blue', NONE: 'gray' }[priority] || 'gray';
  return (
    <Badge tone={tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.color}`} />
      {meta.label}
    </Badge>
  );
}

export function TypeBadge({ type }) {
  return <Badge tone="gray">{typeLabel(type)}</Badge>;
}
