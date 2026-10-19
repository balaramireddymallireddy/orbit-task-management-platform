import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';

export const searchRouter = Router();
searchRouter.use(requireAuth);

searchRouter.get('/', asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const workspaceId = req.query.workspaceId;
  if (!q || q.length < 2) return res.json({ tasks: [], projects: [], comments: [] });

  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId: req.user.id, ...(workspaceId ? { workspaceId } : {}) },
    select: { workspaceId: true },
  });
  const workspaceIds = memberships.map((m) => m.workspaceId);
  if (!workspaceIds.length) return res.json({ tasks: [], projects: [], comments: [] });

  const [tasks, projects, comments] = await Promise.all([
    prisma.task.findMany({
      where: {
        archived: false,
        project: { workspaceId: { in: workspaceIds } },
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { identifier: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      },
      include: {
        project: { select: { id: true, name: true, key: true, workspaceId: true } },
        assignee: { select: { id: true, name: true, avatarUrl: true } },
      },
      take: 20,
    }),
    prisma.project.findMany({
      where: {
        archived: false,
        workspaceId: { in: workspaceIds },
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { key: { contains: q, mode: 'insensitive' } },
        ],
      },
      take: 10,
    }),
    prisma.taskComment.findMany({
      where: {
        body: { contains: q, mode: 'insensitive' },
        task: { project: { workspaceId: { in: workspaceIds } } },
      },
      include: {
        task: { select: { id: true, identifier: true, title: true, project: { select: { workspaceId: true } } } },
        author: { select: { id: true, name: true, avatarUrl: true } },
      },
      take: 10,
    }),
  ]);

  res.json({ tasks, projects, comments });
}));
