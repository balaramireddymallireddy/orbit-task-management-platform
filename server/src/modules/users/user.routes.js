import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { getWorkspaceForUser } from '../../lib/access.js';

export const userRouter = Router();
userRouter.use(requireAuth);

userRouter.get('/search', asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const workspaceId = req.query.workspaceId;
  if (!workspaceId || q.length < 1) return res.json({ users: [] });
  await getWorkspaceForUser(workspaceId, req.user.id);
  const members = await prisma.workspaceMembership.findMany({
    where: {
      workspaceId,
      user: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] },
    },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    take: 10,
  });
  res.json({ users: members.map((m) => m.user) });
}));
