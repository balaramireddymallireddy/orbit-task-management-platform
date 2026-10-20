import { z } from 'zod';
import { getIO } from './socket.js';

export const REALTIME_EVENTS = Object.freeze({
  TASK_CREATED: 'task:created',
  TASK_UPDATED: 'task:updated',
  TASK_DELETED: 'task:deleted',
  TASKS_BULK_UPDATED: 'tasks:bulk_updated',
});

const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const TASK_PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'];

const taskSummarySchema = z.object({
  id: z.string().uuid(),
  identifier: z.string().min(1).max(32),
  title: z.string().min(1).max(200),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  projectId: z.string().uuid(),
  assigneeId: z.string().uuid().nullable(),
  version: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
}).strict();

const changesSchema = z.record(z.record(z.unknown()));

const taskCreatedEventSchema = z.object({
  type: z.literal(REALTIME_EVENTS.TASK_CREATED),
  workspaceId: z.string().uuid(),
  task: taskSummarySchema,
}).strict();

const taskUpdatedEventSchema = z.object({
  type: z.literal(REALTIME_EVENTS.TASK_UPDATED),
  workspaceId: z.string().uuid(),
  task: taskSummarySchema,
  changes: changesSchema,
}).strict();

const taskDeletedEventSchema = z.object({
  type: z.literal(REALTIME_EVENTS.TASK_DELETED),
  workspaceId: z.string().uuid(),
  taskId: z.string().uuid(),
  projectId: z.string().uuid(),
}).strict();

const tasksBulkUpdatedEventSchema = z.object({
  type: z.literal(REALTIME_EVENTS.TASKS_BULK_UPDATED),
  workspaceId: z.string().uuid(),
  taskIds: z.array(z.string().uuid()).min(1).max(200),
  changes: changesSchema,
}).strict();

export const realtimeEventSchema = z.discriminatedUnion('type', [
  taskCreatedEventSchema,
  taskUpdatedEventSchema,
  taskDeletedEventSchema,
  tasksBulkUpdatedEventSchema,
]);

function taskSummary(task) {
  return taskSummarySchema.parse({
    id: task.id,
    identifier: task.identifier,
    title: task.title,
    status: task.status,
    priority: task.priority,
    projectId: task.projectId,
    assigneeId: task.assigneeId ?? null,
    version: task.version,
    updatedAt: task.updatedAt instanceof Date ? task.updatedAt.toISOString() : task.updatedAt,
  });
}

function publish(event) {
  const payload = realtimeEventSchema.parse(event);
  const io = getIO();
  if (!io) return;
  io.to(`workspace:${payload.workspaceId}`).emit(payload.type, payload);
}

export function emitTaskCreated(task, workspaceId) {
  publish({
    type: REALTIME_EVENTS.TASK_CREATED,
    workspaceId,
    task: taskSummary(task),
  });
}

export function emitTaskUpdated(task, workspaceId, changes = {}) {
  publish({
    type: REALTIME_EVENTS.TASK_UPDATED,
    workspaceId,
    task: taskSummary(task),
    changes,
  });
}

export function emitTaskDeleted(task) {
  publish({
    type: REALTIME_EVENTS.TASK_DELETED,
    workspaceId: task.project.workspaceId,
    taskId: task.id,
    projectId: task.projectId,
  });
}

export function emitTasksBulkUpdated(workspaceId, taskIds, changes = {}) {
  publish({
    type: REALTIME_EVENTS.TASKS_BULK_UPDATED,
    workspaceId,
    taskIds,
    changes,
  });
}
