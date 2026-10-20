import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { assertWorkspaceMember, getProjectForUser, getWorkspaceForUser, rank } from '../../lib/access.js';
import { recordActivity } from '../../lib/activity.js';
import { createTaskSchema, createTask } from '../tasks/task.service.js';
import { listTasks } from '../tasks/task.service.js';

export const projectRouter = Router();
projectRouter.use(requireAuth);

const projectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  key: z.string().trim().regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2-10 uppercase letters/numbers starting with a letter'),
  description: z.string().max(1000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().max(40).optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']).optional(),
  leadId: z.string().uuid().nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  targetDate: z.coerce.date().nullable().optional(),
});

projectRouter.get('/:projectId', asyncHandler(async (req, res) => {
  const { project, membership } = await getProjectForUser(req.params.projectId, req.user.id);
  const [taskCounts, memberCount] = await Promise.all([
    prisma.task.groupBy({
      by: ['status'],
      where: { projectId: project.id, archived: false },
      _count: true,
    }),
    prisma.projectMembership.count({ where: { projectId: project.id } }),
  ]);
  res.json({
    project: {
      ...project,
      role: membership.role,
      taskCounts: Object.fromEntries(taskCounts.map((t) => [t.status, t._count])),
      memberCount,
    },
  });
}));

projectRouter.patch('/:projectId', asyncHandler(async (req, res) => {
  const { project: existing, membership } = await getProjectForUser(req.params.projectId, req.user.id, 'MEMBER');
  const data = projectSchema.partial().parse(req.body);
  if (('status' in data || 'leadId' in data) && rank(membership.role) < rank('ADMIN')) {
    throw forbidden('Only workspace admins can change project status or lead');
  }
  if (data.leadId) {
    await assertWorkspaceMember(existing.workspaceId, data.leadId, 'Project lead must be a member of this workspace');
  }
  const project = await prisma.project.update({ where: { id: req.params.projectId }, data });
  await recordActivity({
    workspaceId: project.workspaceId,
    actorId: req.user.id,
    type: 'project.updated',
    metadata: { projectId: project.id, fields: Object.keys(data) },
  });
  res.json({ project });
}));

projectRouter.delete('/:projectId', asyncHandler(async (req, res) => {
  const { project } = await getProjectForUser(req.params.projectId, req.user.id, 'ADMIN');
  await prisma.project.update({ where: { id: project.id }, data: { archived: true, status: 'ARCHIVED' } });
  res.status(204).end();
}));

projectRouter.post('/:projectId/restore', asyncHandler(async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.projectId } });
  if (!project) throw notFound('Project not found');
  await getWorkspaceForUser(project.workspaceId, req.user.id, 'ADMIN');
  const restored = await prisma.project.update({
    where: { id: project.id },
    data: { archived: false, status: 'ACTIVE' },
  });
  res.json({ project: restored });
}));

projectRouter.get('/:projectId/tasks', asyncHandler(async (req, res) => {
  const { project } = await getProjectForUser(req.params.projectId, req.user.id);
  const result = await listTasks({ ...req.query, projectId: project.id, workspaceId: project.workspaceId });
  res.json(result);
}));

projectRouter.post('/:projectId/tasks', asyncHandler(async (req, res) => {
  const { project } = await getProjectForUser(req.params.projectId, req.user.id, 'MEMBER');
  const payload = createTaskSchema.parse(req.body);
  const task = await createTask({ project, userId: req.user.id, payload });
  res.status(201).json({ task });
}));

projectRouter.get('/:projectId/stats', asyncHandler(async (req, res) => {
  const { project } = await getProjectForUser(req.params.projectId, req.user.id);
  const tasks = await prisma.task.findMany({
    where: { projectId: project.id, archived: false },
    select: { status: true, priority: true, assigneeId: true, dueDate: true, completedAt: true, estimate: true },
  });
  const byStatus = {};
  const byPriority = {};
  const byAssignee = {};
  for (const t of tasks) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
    const key = t.assigneeId || 'unassigned';
    byAssignee[key] = (byAssignee[key] || 0) + 1;
  }
  res.json({
    total: tasks.length,
    completed: tasks.filter((t) => t.status === 'DONE').length,
    overdue: tasks.filter((t) => t.dueDate && t.status !== 'DONE' && t.dueDate < new Date()).length,
    byStatus,
    byPriority,
    byAssignee,
  });
}));
