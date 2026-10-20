import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { AppError, badRequest, notFound } from '../../lib/errors.js';
import { recordActivity } from '../../lib/activity.js';
import { createNotification, emitNotification } from '../../lib/notify.js';
import { emitTaskCreated, emitTaskUpdated } from '../../lib/realtimeEvents.js';

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
  priority: z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
  type: z.enum(['TASK', 'BUG', 'FEATURE', 'IMPROVEMENT']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  parentId: z.string().uuid().nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  estimate: z.number().int().min(0).max(1000).nullable().optional(),
  labelIds: z.array(z.string().uuid()).max(20).optional(),
});

const taskInclude = {
  labels: { include: { label: true } },
  assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
  creator: { select: { id: true, name: true, email: true, avatarUrl: true } },
  _count: { select: { subtasks: true, comments: true } },
};

export async function createTask({ project, userId, payload }) {
  const { labelIds = [], ...data } = payload;

  if (data.assigneeId) {
    const membership = await prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId: project.workspaceId, userId: data.assigneeId } },
    });
    if (!membership) throw badRequest('Assignee must be a member of this workspace');
  }

  if (data.parentId) {
    const parent = await prisma.task.findUnique({ where: { id: data.parentId } });
    if (!parent || parent.projectId !== project.id) throw badRequest('Parent task must belong to the same project');
    if (parent.parentId) throw badRequest('Nesting deeper than one level is not supported');
  }

  if (labelIds.length) {
    const count = await prisma.label.count({ where: { id: { in: labelIds }, workspaceId: project.workspaceId } });
    if (count !== labelIds.length) throw badRequest('One or more labels are invalid');
  }

  const positionBase = Date.now() % 1000000;
  const watcherIds = [...new Set([userId, data.assigneeId].filter(Boolean))];

  const { task, notification } = await prisma.$transaction(async (tx) => {
    const projectUpdate = await tx.project.update({
      where: { id: project.id },
      data: { taskCounter: { increment: 1 } },
      select: { key: true, taskCounter: true },
    });
    const identifier = `${projectUpdate.key}-${projectUpdate.taskCounter}`;
    const task = await tx.task.create({
      data: {
        identifier,
        projectId: project.id,
        creatorId: userId,
        position: positionBase,
        ...data,
        completedAt: data.status === 'DONE' ? new Date() : null,
        labels: labelIds.length ? { create: labelIds.map((labelId) => ({ labelId })) } : undefined,
        watching: { create: watcherIds.map((watcherId) => ({ userId: watcherId })) },
      },
      include: taskInclude,
    });

    await recordActivity({
      workspaceId: project.workspaceId,
      taskId: task.id,
      actorId: userId,
      type: 'task.created',
      metadata: { title: task.title, identifier: task.identifier },
    }, { tx });

    let notification = null;
    if (task.assigneeId && task.assigneeId !== userId) {
      notification = await createNotification({
        userId: task.assigneeId,
        type: 'task.assigned',
        title: `You were assigned ${task.identifier}`,
        body: task.title,
        link: `/tasks/${task.id}`,
        taskId: task.id,
      }, { tx });
    }
    return { task, notification };
  });

  emitNotification(notification);
  emitTaskCreated(task, project.workspaceId);
  return task;
}

export async function listTasks({ projectId, workspaceId, status, priority, assigneeId, labelId, search, overdue, sort = 'position', order = 'asc', page = 1, limit = 100, includeArchived }) {
  const where = {
    ...(projectId ? { projectId } : {}),
    ...(workspaceId ? { project: { workspaceId } } : {}),
    ...(includeArchived === 'true' ? {} : { archived: false }),
    ...(status ? { status: { in: String(status).split(',') } } : {}),
    ...(priority ? { priority: { in: String(priority).split(',') } } : {}),
    ...(assigneeId === 'unassigned' ? { assigneeId: null } : assigneeId ? { assigneeId } : {}),
    ...(labelId ? { labels: { some: { labelId } } } : {}),
    ...(search ? {
      OR: [
        { title: { contains: String(search), mode: 'insensitive' } },
        { identifier: { contains: String(search), mode: 'insensitive' } },
      ],
    } : {}),
    ...(overdue === 'true' ? { dueDate: { lt: new Date() }, status: { not: 'DONE' } } : {}),
  };

  const sortField = ['position', 'createdAt', 'updatedAt', 'dueDate', 'priority', 'title', 'status'].includes(sort) ? sort : 'position';
  const take = Math.min(Number(limit) || 100, 200);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

  const [tasks, total] = await Promise.all([
    prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: [{ [sortField]: order === 'desc' ? 'desc' : 'asc' }],
      skip,
      take,
    }),
    prisma.task.count({ where }),
  ]);

  return { tasks, pagination: { total, page: Math.max(Number(page) || 1, 1), limit: take, pages: Math.ceil(total / take) } };
}

export async function updateTask({ task, userId, data }) {
  const { labelIds, ...fields } = data;
  const before = { ...task };

  if (fields.version !== undefined && fields.version !== task.version) {
    throw new AppError(
      409,
      'VERSION_CONFLICT',
      'This task was modified by someone else. Refresh and try again.'
    );
  }
  const expectedVersion = fields.version;
  delete fields.version;

  if (fields.assigneeId) {
    const membership = await prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId: task.project.workspaceId, userId: fields.assigneeId } },
    });
    if (!membership) throw badRequest('Assignee must be a member of this workspace');
  }

  if (fields.parentId) {
    if (fields.parentId === task.id) throw badRequest('A task cannot be its own parent');
    const parent = await prisma.task.findUnique({ where: { id: fields.parentId } });
    if (!parent || parent.projectId !== task.projectId) throw badRequest('Parent must be in the same project');
    if (parent.parentId) throw badRequest('Nesting deeper than one level is not supported');
    const hasChildren = await prisma.task.count({ where: { parentId: task.id } });
    if (hasChildren) throw badRequest('A task with subtasks cannot become a subtask');
  }

  if (labelIds) {
    const count = await prisma.label.count({ where: { id: { in: labelIds }, workspaceId: task.project.workspaceId } });
    if (count !== labelIds.length) throw badRequest('One or more labels are invalid');
  }

  if (fields.status === 'DONE' && task.status !== 'DONE') fields.completedAt = new Date();
  if (fields.status && fields.status !== 'DONE' && task.status === 'DONE') fields.completedAt = null;

  const changes = {};
  for (const key of Object.keys(fields)) {
    if (['title', 'description', 'status', 'priority', 'assigneeId', 'dueDate', 'startDate', 'estimate', 'type'].includes(key)) {
      const oldVal = before[key] instanceof Date ? before[key]?.toISOString() : before[key];
      const newVal = fields[key] instanceof Date ? fields[key]?.toISOString() : fields[key];
      if (oldVal !== newVal) changes[key] = { from: oldVal ?? null, to: newVal ?? null };
    }
  }
  if (labelIds) changes.labels = { updated: true };

  const { updated, notification } = await prisma.$transaction(async (tx) => {
    if (labelIds) {
      await tx.taskLabel.deleteMany({ where: { taskId: task.id } });
      if (labelIds.length) {
        await tx.taskLabel.createMany({
          data: labelIds.map((labelId) => ({ taskId: task.id, labelId })),
        });
      }
    }
    const result = await tx.task.updateMany({
      where: {
        id: task.id,
        ...(expectedVersion !== undefined ? { version: expectedVersion } : {}),
      },
      data: { ...fields, version: { increment: 1 } },
    });
    if (result.count === 0) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'This task was modified by someone else. Refresh and try again.'
      );
    }
    const updated = await tx.task.findUnique({ where: { id: task.id }, include: taskInclude });

    if (Object.keys(changes).length) {
      await recordActivity({
        workspaceId: task.project.workspaceId,
        taskId: task.id,
        actorId: userId,
        type: 'task.updated',
        metadata: changes,
      }, { tx });
    }

    let notification = null;
    if (fields.assigneeId) {
      await tx.taskWatcher.createMany({
        data: [{ taskId: task.id, userId: fields.assigneeId }],
        skipDuplicates: true,
      });
      if (fields.assigneeId !== task.assigneeId && fields.assigneeId !== userId) {
        notification = await createNotification({
          userId: fields.assigneeId,
          type: 'task.assigned',
          title: `You were assigned ${task.identifier}`,
          body: updated.title,
          link: `/tasks/${task.id}`,
          taskId: task.id,
        }, { tx });
      }
    }
    return { updated, notification };
  });

  emitNotification(notification);
  emitTaskUpdated(updated, task.project.workspaceId, changes);
  return updated;
}

export async function addsDependencyCycle(blockedId, blockingId) {
  if (blockedId === blockingId) return true;
  const visited = new Set();
  const stack = [blockingId];
  while (stack.length) {
    const current = stack.pop();
    if (current === blockedId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const deps = await prisma.taskDependency.findMany({
      where: { blockedId: current },
      select: { blockingId: true },
    });
    for (const d of deps) stack.push(d.blockingId);
  }
  return false;
}
