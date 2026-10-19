import { prisma } from './prisma.js';
import { rank } from './access.js';

async function chooseSuccessor(tx, workspaceId, excludeUserId) {
  const members = await tx.workspaceMembership.findMany({
    where: { workspaceId, userId: { not: excludeUserId } },
  });
  if (!members.length) return null;
  members.sort((a, b) => rank(b.role) - rank(a.role) || a.createdAt - b.createdAt);
  return members[0].userId;
}

export async function deleteAccount(userId) {
  await prisma.$transaction(async (tx) => {
    const owned = await tx.workspace.findMany({ where: { ownerId: userId }, select: { id: true } });
    for (const workspace of owned) {
      const successor = await chooseSuccessor(tx, workspace.id, userId);
      if (successor) {
        await tx.workspace.update({ where: { id: workspace.id }, data: { ownerId: successor } });
        await tx.workspaceMembership.updateMany({
          where: { workspaceId: workspace.id, userId: successor },
          data: { role: 'OWNER' },
        });
      } else {
        await tx.workspace.delete({ where: { id: workspace.id } });
      }
    }

    const events = await tx.activityEvent.findMany({
      where: { actorId: userId },
      select: { id: true, workspaceId: true },
    });
    for (const event of events) {
      const workspace = await tx.workspace.findUnique({
        where: { id: event.workspaceId },
        select: { ownerId: true },
      });
      if (workspace) {
        await tx.activityEvent.update({ where: { id: event.id }, data: { actorId: workspace.ownerId } });
      }
    }

    const tasks = await tx.task.findMany({
      where: { creatorId: userId },
      select: { id: true, project: { select: { workspace: { select: { ownerId: true } } } } },
    });
    for (const task of tasks) {
      const ownerId = task.project?.workspace?.ownerId;
      if (ownerId) await tx.task.update({ where: { id: task.id }, data: { creatorId: ownerId } });
    }

    const invitations = await tx.workspaceInvitation.findMany({
      where: { inviterId: userId },
      select: { id: true, workspace: { select: { ownerId: true } } },
    });
    for (const invitation of invitations) {
      const ownerId = invitation.workspace?.ownerId;
      if (ownerId) {
        await tx.workspaceInvitation.update({ where: { id: invitation.id }, data: { inviterId: ownerId } });
      } else {
        await tx.workspaceInvitation.delete({ where: { id: invitation.id } });
      }
    }

    await tx.taskWatcher.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });
}
