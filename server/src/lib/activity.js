import { prisma } from './prisma.js';

export async function recordActivity({ workspaceId, taskId, actorId, type, metadata = {} }) {
  return prisma.activityEvent.create({
    data: { workspaceId, taskId, actorId, type, metadata },
  });
}
