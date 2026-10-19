import { prisma } from '../lib/prisma.js';
import { unauthorized } from '../lib/errors.js';

export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;
    if (!userId) return next(unauthorized());
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      req.session.destroy(() => {});
      return next(unauthorized());
    }
    req.user = user;
    return next();
  } catch (e) {
    next(e);
  }
}

export async function loadMembership(req, res, next) {
  try {
    const workspaceId = req.params.workspaceId || req.workspaceId;
    if (!workspaceId) return next();
    const membership = await prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
    });
    req.membership = membership;
    req.workspaceId = workspaceId;
    next();
  } catch (e) {
    next(e);
  }
}
