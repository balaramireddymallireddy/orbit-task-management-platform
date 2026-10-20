import { prisma } from './prisma.js';

export async function recordActivity({ workspaceId, taskId, actorId, type, metadata = {} }, { tx } = {}) {
  const db = tx ?? prisma;
  return db.activityEvent.create({
    data: { workspaceId, taskId, actorId, type, metadata },
  });
}
