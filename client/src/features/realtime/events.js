import { z } from 'zod';

export const REALTIME_EVENTS = Object.freeze({
  TASK_CREATED: 'task:created',
  TASK_UPDATED: 'task:updated',
  TASK_DELETED: 'task:deleted',
  TASKS_BULK_UPDATED: 'tasks:bulk_updated',
  COMMENT_CREATED: 'comment:created',
  NOTIFICATION_NEW: 'notification:new',
  SESSION_EXPIRED: 'session:expired',
});

const taskSchema = z.object({
  id: z.string().uuid(),
  identifier: z.string().min(1).max(32),
  title: z.string().min(1).max(200),
  status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']),
  priority: z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']),
  projectId: z.string().uuid(),
  assigneeId: z.string().uuid().nullable(),
  version: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
}).strict();

const changes = z.record(z.any());

const taskEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal(REALTIME_EVENTS.TASK_CREATED), workspaceId: z.string().uuid(), task: taskSchema }).strict(),
  z.object({ type: z.literal(REALTIME_EVENTS.TASK_UPDATED), workspaceId: z.string().uuid(), task: taskSchema, changes }).strict(),
  z.object({ type: z.literal(REALTIME_EVENTS.TASK_DELETED), workspaceId: z.string().uuid(), taskId: z.string().uuid(), projectId: z.string().uuid() }).strict(),
  z.object({ type: z.literal(REALTIME_EVENTS.TASKS_BULK_UPDATED), workspaceId: z.string().uuid(), taskIds: z.array(z.string().uuid()).min(1).max(200), changes }).strict(),
]);

export function parseRealtimeEvent(event) {
  const parsed = taskEventSchema.safeParse(event);
  return parsed.success ? parsed.data : null;
}
