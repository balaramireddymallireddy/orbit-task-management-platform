export const TASK_STATUSES = [
  { value: 'BACKLOG', label: 'Backlog' },
  { value: 'TODO', label: 'To Do' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'IN_REVIEW', label: 'In Review' },
  { value: 'DONE', label: 'Done' },
];

export const TASK_PRIORITIES = [
  { value: 'URGENT', label: 'Urgent', color: 'bg-red-500' },
  { value: 'HIGH', label: 'High', color: 'bg-orange-500' },
  { value: 'MEDIUM', label: 'Medium', color: 'bg-yellow-500' },
  { value: 'LOW', label: 'Low', color: 'bg-blue-500' },
  { value: 'NONE', label: 'None', color: 'bg-ink-400' },
];

export const TASK_TYPES = [
  { value: 'TASK', label: 'Task' },
  { value: 'BUG', label: 'Bug' },
  { value: 'FEATURE', label: 'Feature' },
  { value: 'IMPROVEMENT', label: 'Improvement' },
];

export const PROJECT_STATUSES = [
  { value: 'PLANNED', label: 'Planned' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ON_HOLD', label: 'On Hold' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export const ROLE_LABELS = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  MEMBER: 'Member',
  GUEST: 'Guest',
};

export const statusLabel = (v) => TASK_STATUSES.find((s) => s.value === v)?.label || v;
export const priorityMeta = (v) => TASK_PRIORITIES.find((p) => p.value === v) || TASK_PRIORITIES[4];
export const typeLabel = (v) => TASK_TYPES.find((t) => t.value === v)?.label || v;
export const projectStatusLabel = (v) => PROJECT_STATUSES.find((s) => s.value === v)?.label || v;

export const TASK_STATUS_COLORS = {
  BACKLOG: '#94a3b8',
  TODO: '#0ea5e9',
  IN_PROGRESS: '#0d9488',
  IN_REVIEW: '#f59e0b',
  DONE: '#10b981',
};

export const TASK_PRIORITY_COLORS = {
  URGENT: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#0ea5e9',
  NONE: '#94a3b8',
};
