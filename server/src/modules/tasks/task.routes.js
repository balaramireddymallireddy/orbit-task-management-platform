import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { getTaskForUser, getProjectForUser, getWorkspaceForUser, nextTaskIdentifier } from '../../lib/access.js';
import { recordActivity } from '../../lib/activity.js';
import { getIO } from '../../lib/socket.js';
import { emitTaskCreated, emitTaskDeleted, emitTaskUpdated, emitTasksBulkUpdated } from '../../lib/realtimeEvents.js';
import { createTask, createTaskSchema, updateTask, addsDependencyCycle } from './task.service.js';
import { createNotification, emitNotification } from '../../lib/notify.js';
import { extractMentionIds, mentionPlainText, normalizeMentionTokens } from '../../lib/mentions.js';

export const taskRouter = Router();
taskRouter.use(requireAuth);

taskRouter.get('/', asyncHandler(async (req, res) => {
  const { workspaceId } = req.query;
  if (!workspaceId) throw badRequest('workspaceId is required');
  await getWorkspaceForUser(workspaceId, req.user.id);
  const { listTasks } = await import('./task.service.js');
  const result = await listTasks({ ...req.query, workspaceId, projectId: undefined });
  res.json(result);
}));


const detailInclude = {
  labels: { include: { label: true } },
  assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
  creator: { select: { id: true, name: true, email: true, avatarUrl: true } },
  project: { select: { id: true, name: true, key: true, color: true, workspaceId: true } },
  parent: { select: { id: true, identifier: true, title: true, status: true } },
  subtasks: {
    where: { archived: false },
    include: {
      assignee: { select: { id: true, name: true, avatarUrl: true } },
      _count: { select: { comments: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
  blockedBy: {
    include: {
      blocking: { select: { id: true, identifier: true, title: true, status: true } },
    },
  },
  blocking: {
    include: {
      blocked: { select: { id: true, identifier: true, title: true, status: true } },
    },
  },
  watching: { select: { userId: true } },
  _count: { select: { comments: true } },
};

async function loadTaskDetail(taskId, userId) {
  const full = await prisma.task.findUnique({ where: { id: taskId }, include: detailInclude });
  if (!full) return null;
  return { ...full, watching: full.watching.filter((watcher) => watcher.userId === userId) };
}

taskRouter.get('/:taskId', asyncHandler(async (req, res) => {
  const { task, membership } = await getTaskForUser(req.params.taskId, req.user.id);
  const full = await loadTaskDetail(task.id, req.user.id);
  res.json({ task: { ...full, role: membership.role } });
}));

taskRouter.get('/by-identifier/:identifier', asyncHandler(async (req, res) => {
  const identifier = req.params.identifier.toUpperCase();
  const workspaceId = req.query.workspaceId;
  const found = await prisma.task.findFirst({
    where: { identifier, ...(workspaceId ? { project: { workspaceId } } : {}) },
  });
  if (!found) throw notFound('Task not found');
  const { task, membership } = await getTaskForUser(found.id, req.user.id);
  const full = await loadTaskDetail(task.id, req.user.id);
  res.json({ task: { ...full, role: membership.role } });
}));

taskRouter.patch('/:taskId', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const schema = createTaskSchema.partial().extend({ version: z.number().int().optional() });
  const data = schema.parse(req.body);
  const updated = await updateTask({ task, userId: req.user.id, data });
  res.json({ task: updated });
}));

taskRouter.post('/:taskId/reorder', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const { status, beforeId, afterId } = z.object({
    status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']),
    beforeId: z.string().uuid().nullable().optional(),
    afterId: z.string().uuid().nullable().optional(),
  }).parse(req.body);

  let position = Date.now() % 1000000;
  if (beforeId) {
    const before = await prisma.task.findUnique({ where: { id: beforeId } });
    const after = afterId ? await prisma.task.findUnique({ where: { id: afterId } }) : null;
    if (before && after) position = (before.position + after.position) / 2;
    else if (before) position = before.position + 1;
  } else if (afterId) {
    const after = await prisma.task.findUnique({ where: { id: afterId } });
    if (after) position = after.position - 1;
  }

  const updated = await prisma.task.update({
    where: { id: task.id },
    data: {
      status,
      position,
      completedAt: status === 'DONE' && task.status !== 'DONE' ? new Date() : status !== 'DONE' ? null : task.completedAt,
      version: { increment: 1 },
    },
  });
  if (status !== task.status) {
    await recordActivity({
      workspaceId: task.project.workspaceId,
      taskId: task.id,
      actorId: req.user.id,
      type: 'task.moved',
      metadata: { from: task.status, to: status },
    });
  }
  const changes = {};
  if (status !== task.status) changes.status = { from: task.status, to: status };
  if (position !== task.position) changes.position = { from: task.position, to: position };
  emitTaskUpdated(updated, task.project.workspaceId, changes);
  res.json({ task: updated });
}));

taskRouter.delete('/:taskId', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  await prisma.task.delete({ where: { id: task.id } });
  await recordActivity({
    workspaceId: task.project.workspaceId,
    actorId: req.user.id,
    type: 'task.deleted',
    metadata: { identifier: task.identifier, title: task.title },
  });
  emitTaskDeleted(task);
  res.status(204).end();
}));

taskRouter.post('/:taskId/archive', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const updated = await prisma.task.update({ where: { id: task.id }, data: { archived: true } });
  emitTaskUpdated(updated, task.project.workspaceId, { archived: { from: task.archived, to: true } });
  res.json({ task: updated });
}));

taskRouter.post('/:taskId/restore', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const updated = await prisma.task.update({ where: { id: task.id }, data: { archived: false } });
  emitTaskUpdated(updated, task.project.workspaceId, { archived: { from: task.archived, to: false } });
  res.json({ task: updated });
}));

taskRouter.post('/:taskId/duplicate', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const { project } = await getProjectForUser(task.projectId, req.user.id, 'MEMBER');
  const identifier = await nextTaskIdentifier(project.id);
  const copy = await prisma.task.create({
    data: {
      identifier,
      projectId: task.projectId,
      creatorId: req.user.id,
      title: `${task.title} (copy)`,
      description: task.description,
      status: task.status,
      priority: task.priority,
      type: task.type,
      assigneeId: task.assigneeId,
      startDate: task.startDate,
      dueDate: task.dueDate,
      estimate: task.estimate,
      parentId: task.parentId,
      labels: { create: task.labels.map((l) => ({ labelId: l.labelId })) },
    },
    include: { labels: { include: { label: true } } },
  });
  await recordActivity({
    workspaceId: task.project.workspaceId,
    taskId: copy.id,
    actorId: req.user.id,
    type: 'task.created',
    metadata: { title: copy.title, identifier: copy.identifier, duplicatedFrom: task.identifier },
  });
  emitTaskCreated(copy, task.project.workspaceId);
  res.status(201).json({ task: copy });
}));

taskRouter.post('/:taskId/subtasks', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  if (task.parentId) throw badRequest('Subtasks cannot have their own subtasks');
  const { project } = await getProjectForUser(task.projectId, req.user.id, 'MEMBER');
  const payload = createTaskSchema.parse({ ...req.body, parentId: task.id });
  const child = await createTask({ project, userId: req.user.id, payload });
  res.status(201).json({ task: child });
}));

taskRouter.get('/:taskId/watchers', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  const watchers = await prisma.taskWatcher.findMany({
    where: { taskId: task.id },
    orderBy: { userId: 'asc' },
  });
  res.json({ watching: watchers.some((watcher) => watcher.userId === req.user.id), count: watchers.length });
}));

taskRouter.post('/:taskId/watch', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  await prisma.taskWatcher.upsert({
    where: { taskId_userId: { taskId: task.id, userId: req.user.id } },
    update: {},
    create: { taskId: task.id, userId: req.user.id },
  });
  res.json({ watching: true });
}));

taskRouter.delete('/:taskId/watch', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  await prisma.taskWatcher.deleteMany({ where: { taskId: task.id, userId: req.user.id } });
  res.json({ watching: false });
}));

taskRouter.get('/:taskId/comments', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  const comments = await prisma.taskComment.findMany({
    where: { taskId: task.id },
    include: { author: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { createdAt: 'asc' },
    take: 200,
  });
  res.json({ comments });
}));

taskRouter.post('/:taskId/comments', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  const parsed = z.object({ body: z.string().trim().min(1).max(5000) }).parse(req.body);
  const askedIds = extractMentionIds(parsed.body);

  const { comment, notifications } = await prisma.$transaction(async (tx) => {
    const mentioned = askedIds.length
      ? await tx.workspaceMembership.findMany({
        where: {
          workspaceId: task.project.workspaceId,
          userId: { in: askedIds },
        },
        select: { userId: true, user: { select: { name: true } } },
      })
      : [];
    const namesById = new Map(mentioned.map((member) => [member.userId, member.user.name]));
    const body = normalizeMentionTokens(parsed.body, namesById);
    const comment = await tx.taskComment.create({
      data: { taskId: task.id, authorId: req.user.id, body },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    });
    await recordActivity({
      workspaceId: task.project.workspaceId,
      taskId: task.id,
      actorId: req.user.id,
      type: 'comment.created',
      metadata: { commentId: comment.id },
    }, { tx });

    await tx.taskWatcher.createMany({
      data: [{ taskId: task.id, userId: req.user.id }],
      skipDuplicates: true,
    });

    const mentionIds = new Set(mentioned.map((member) => member.userId).filter((id) => id !== req.user.id));
    const watchers = await tx.taskWatcher.findMany({ where: { taskId: task.id }, select: { userId: true } });
    const candidateWatcherIds = watchers
      .map((watcher) => watcher.userId)
      .filter((id) => id !== req.user.id && !mentionIds.has(id));
    const currentWatchers = candidateWatcherIds.length
      ? await tx.workspaceMembership.findMany({
        where: {
          workspaceId: task.project.workspaceId,
          userId: { in: candidateWatcherIds },
        },
        select: { userId: true },
      })
      : [];
    const watcherIds = currentWatchers.map((member) => member.userId);

    const excerpt = mentionPlainText(body);
    const link = `/tasks/${task.id}`;
    const created = [];
    for (const userId of mentionIds) {
      const notification = await createNotification({
        userId,
        type: 'comment.mention',
        title: `${req.user.name} mentioned you on ${task.identifier}`,
        body: excerpt,
        link,
        taskId: task.id,
      }, { tx });
      if (notification) created.push(notification);
    }
    for (const userId of watcherIds) {
      const notification = await createNotification({
        userId,
        type: 'comment.created',
        title: `New comment on ${task.identifier}`,
        body: `${req.user.name}: ${excerpt}`,
        link,
        taskId: task.id,
      }, { tx });
      if (notification) created.push(notification);
    }
    return { comment, notifications: created };
  });

  notifications.forEach(emitNotification);
  const io = getIO();
  if (io) io.to(`workspace:${task.project.workspaceId}`).emit('comment:created', { taskId: task.id, comment });
  res.status(201).json({ comment });
}));

taskRouter.patch('/:taskId/comments/:commentId', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  const { body } = z.object({ body: z.string().trim().min(1).max(5000) }).parse(req.body);
  const comment = await prisma.taskComment.findUnique({ where: { id: req.params.commentId } });
  if (!comment || comment.taskId !== task.id) throw notFound('Comment not found');
  if (comment.authorId !== req.user.id) throw badRequest('You can only edit your own comments');
  const updated = await prisma.taskComment.update({
    where: { id: comment.id },
    data: { body, editedAt: new Date() },
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
  });
  res.json({ comment: updated });
}));

taskRouter.delete('/:taskId/comments/:commentId', asyncHandler(async (req, res) => {
  const { task, membership } = await getTaskForUser(req.params.taskId, req.user.id);
  const comment = await prisma.taskComment.findUnique({ where: { id: req.params.commentId } });
  if (!comment || comment.taskId !== task.id) throw notFound('Comment not found');
  const canDelete = comment.authorId === req.user.id || ['OWNER', 'ADMIN'].includes(membership.role);
  if (!canDelete) throw badRequest('You cannot delete this comment');
  await prisma.taskComment.delete({ where: { id: comment.id } });
  res.status(204).end();
}));

taskRouter.get('/:taskId/activity', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id);
  const events = await prisma.activityEvent.findMany({
    where: { taskId: task.id },
    include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  res.json({ events });
}));

taskRouter.post('/:taskId/dependencies', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const { blockingId, type } = z.object({
    blockingId: z.string().uuid(),
    type: z.enum(['BLOCKS', 'RELATES_TO']).default('BLOCKS'),
  }).parse(req.body);
  if (blockingId === task.id) throw badRequest('A task cannot depend on itself');
  const target = await prisma.task.findUnique({ where: { id: blockingId } });
  if (!target) throw notFound('Task not found');
  if (target.projectId !== task.projectId) throw badRequest('Dependencies must be within the same project');
  if (type === 'BLOCKS' && await addsDependencyCycle(task.id, blockingId)) {
    throw badRequest('This dependency would create a cycle');
  }
  const dep = await prisma.taskDependency.create({
    data: { blockedId: task.id, blockingId, type },
  });
  emitTaskUpdated(task, task.project.workspaceId, { dependencies: { updated: true } });
  res.status(201).json({ dependency: dep });
}));

taskRouter.delete('/:taskId/dependencies/:dependencyId', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const dep = await prisma.taskDependency.findUnique({ where: { id: req.params.dependencyId } });
  if (!dep || dep.blockedId !== task.id) throw notFound('Dependency not found');
  await prisma.taskDependency.delete({ where: { id: dep.id } });
  emitTaskUpdated(task, task.project.workspaceId, { dependencies: { updated: true } });
  res.status(204).end();
}));

taskRouter.patch('/bulk/update', asyncHandler(async (req, res) => {
  const { ids, status, assigneeId, priority } = z.object({
    ids: z.array(z.string().uuid()).min(1).max(200),
    status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
    assigneeId: z.string().uuid().nullable().optional(),
    priority: z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
  }).refine((body) => body.status !== undefined || body.assigneeId !== undefined || body.priority !== undefined, {
    message: 'At least one of status, assigneeId or priority is required',
  }).parse(req.body);

  const tasks = await prisma.task.findMany({
    where: {
      id: { in: ids },
      project: { archived: false, workspace: { archived: false } },
    },
    include: { project: true },
  });

  const workspaceIds = [...new Set(tasks.map((t) => t.project.workspaceId))];
  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId: req.user.id, workspaceId: { in: workspaceIds } },
    select: { workspaceId: true, role: true },
  });
  const roleByWorkspace = new Map(memberships.map((m) => [m.workspaceId, m.role]));
  const allowed = tasks.filter((t) => {
    const role = roleByWorkspace.get(t.project.workspaceId);
    return role && role !== 'GUEST';
  });

  if (assigneeId) {
    const affectedWorkspaceIds = [...new Set(allowed.map((t) => t.project.workspaceId))];
    const assigneeMemberships = await prisma.workspaceMembership.findMany({
      where: { userId: assigneeId, workspaceId: { in: affectedWorkspaceIds } },
      select: { workspaceId: true },
    });
    if (assigneeMemberships.length !== affectedWorkspaceIds.length) {
      throw badRequest('Assignee must be a member of every affected workspace');
    }
  }

  const data = { version: { increment: 1 } };
  if (status) { data.status = status; data.completedAt = status === 'DONE' ? new Date() : null; }
  if (assigneeId !== undefined) data.assigneeId = assigneeId;
  if (priority) data.priority = priority;

  const changedFields = {};
  if (status) changedFields.status = { to: status };
  if (assigneeId !== undefined) changedFields.assigneeId = { to: assigneeId ?? null };
  if (priority) changedFields.priority = { to: priority };

  const notifications = await prisma.$transaction(async (tx) => {
    await tx.task.updateMany({ where: { id: { in: allowed.map((t) => t.id) } }, data });

    if (!assigneeId) return [];

    await tx.taskWatcher.createMany({
      data: allowed.map((task) => ({ taskId: task.id, userId: assigneeId })),
      skipDuplicates: true,
    });
    if (assigneeId === req.user.id) return [];

    const created = [];
    for (const task of allowed.filter((t) => t.assigneeId !== assigneeId)) {
      const notification = await createNotification({
        userId: assigneeId,
        type: 'task.assigned',
        title: `You were assigned ${task.identifier}`,
        body: task.title,
        link: `/tasks/${task.id}`,
        taskId: task.id,
      }, { tx });
      if (notification) created.push(notification);
    }
    return created;
  }, { maxWait: 5000, timeout: 20000 });

  const byWorkspace = new Map();
  for (const t of allowed) {
    const workspaceId = t.project.workspaceId;
    if (!byWorkspace.has(workspaceId)) byWorkspace.set(workspaceId, []);
    byWorkspace.get(workspaceId).push(t.id);
  }
  for (const [workspaceId, taskIds] of byWorkspace) {
    emitTasksBulkUpdated(workspaceId, taskIds, changedFields);
  }

  notifications.forEach(emitNotification);
  res.json({ updated: allowed.length });
}));
