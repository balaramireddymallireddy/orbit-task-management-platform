import { prisma } from '../lib/prisma.js';
import { forbidden, notFound } from '../lib/errors.js';

const ROLE_RANK = { OWNER: 4, ADMIN: 3, MEMBER: 2, GUEST: 1 };

export function hasRole(membership, minRole) {
  if (!membership) return false;
  return ROLE_RANK[membership.role] >= ROLE_RANK[minRole];
}

export async function requireWorkspaceRole(minRole) {
  return async (req, res, next) => {
    try {
      const workspaceId = req.params.workspaceId || req.workspaceId;
      if (!workspaceId) return next(forbidden());
      const membership = await prisma.workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
      });
      if (!membership) return next(notFound('Workspace not found'));
      if (!hasRole(membership, minRole)) return next(forbidden());
      req.membership = membership;
      req.workspaceId = workspaceId;
      next();
    } catch (e) {
      next(e);
    }
  };
}

export async function requireProjectAccess(projectId, userId, minRole = 'GUEST') {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { workspace: true },
  });
  if (!project) return null;
  const membership = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: project.workspaceId, userId } },
  });
  if (!membership) return null;
  if (!hasRole(membership, minRole)) return null;
  return { project, membership };
}
