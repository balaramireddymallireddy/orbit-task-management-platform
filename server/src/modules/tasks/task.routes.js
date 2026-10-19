import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { getTaskForUser, getProjectForUser, getWorkspaceForUser, nextTaskIdentifier } from '../../lib/access.js';
import { recordActivity } from '../../lib/activity.js';
import { getIO } from '../../lib/socket.js';
import { createTask, createTaskSchema, updateTask, addsDependencyCycle } from './task.service.js';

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

taskRouter.get('/:taskId', asyncHandler(async (req, res) => {
  const { task, membership } = await getTaskForUser(req.params.taskId, req.user.id);
  const full = await prisma.task.findUnique({ where: { id: task.id }, include: detailInclude });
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
  const full = await prisma.task.findUnique({ where: { id: task.id }, include: detailInclude });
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
  const io = getIO();
  if (io) io.to(`workspace:${task.project.workspaceId}`).emit('task:updated', updated);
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
  const io = getIO();
  if (io) io.to(`workspace:${task.project.workspaceId}`).emit('task:deleted', { id: task.id });
  res.status(204).end();
}));

taskRouter.post('/:taskId/archive', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const updated = await prisma.task.update({ where: { id: task.id }, data: { archived: true } });
  res.json({ task: updated });
}));

taskRouter.post('/:taskId/restore', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const updated = await prisma.task.update({ where: { id: task.id }, data: { archived: false } });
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
  const { body } = z.object({ body: z.string().trim().min(1).max(5000) }).parse(req.body);
  const comment = await prisma.taskComment.create({
    data: { taskId: task.id, authorId: req.user.id, body },
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
  });
  await recordActivity({
    workspaceId: task.project.workspaceId,
    taskId: task.id,
    actorId: req.user.id,
    type: 'comment.created',
    metadata: { commentId: comment.id },
  });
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
  res.status(201).json({ dependency: dep });
}));

taskRouter.delete('/:taskId/dependencies/:dependencyId', asyncHandler(async (req, res) => {
  const { task } = await getTaskForUser(req.params.taskId, req.user.id, 'MEMBER');
  const dep = await prisma.taskDependency.findUnique({ where: { id: req.params.dependencyId } });
  if (!dep || dep.blockedId !== task.id) throw notFound('Dependency not found');
  await prisma.taskDependency.delete({ where: { id: dep.id } });
  res.status(204).end();
}));

taskRouter.patch('/bulk/update', asyncHandler(async (req, res) => {
  const { ids, status, assigneeId, priority } = z.object({
    ids: z.array(z.string().uuid()).min(1).max(200),
    status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
    assigneeId: z.string().uuid().nullable().optional(),
    priority: z.enum(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
  }).parse(req.body);

  const tasks = await prisma.task.findMany({
    where: { id: { in: ids } },
    include: { project: true },
  });

  const allowed = [];
  for (const t of tasks) {
    const membership = await prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId: t.project.workspaceId, userId: req.user.id } },
    });
    if (membership && membership.role !== 'GUEST') allowed.push(t);
  }

  const data = {};
  if (status) { data.status = status; data.completedAt = status === 'DONE' ? new Date() : null; }
  if (assigneeId !== undefined) data.assigneeId = assigneeId;
  if (priority) data.priority = priority;

  await prisma.task.updateMany({ where: { id: { in: allowed.map((t) => t.id) } }, data });
  res.json({ updated: allowed.length });
}));
