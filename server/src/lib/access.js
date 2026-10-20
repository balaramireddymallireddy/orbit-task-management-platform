import { prisma } from './prisma.js';
import { notFound, forbidden, badRequest } from './errors.js';

const ROLE_RANK = { OWNER: 4, ADMIN: 3, MEMBER: 2, GUEST: 1 };

export function rank(role) {
  return ROLE_RANK[role] || 0;
}

export async function getWorkspaceForUser(workspaceId, userId, minRole = 'GUEST') {
  const membership = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    include: { workspace: true },
  });
  if (!membership || membership.workspace.archived) throw notFound('Workspace not found');
  if (rank(membership.role) < rank(minRole)) throw forbidden();
  return membership;
}

export async function getProjectForUser(projectId, userId, minRole = 'GUEST') {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { workspace: true },
  });
  if (!project || project.workspace.archived) throw notFound('Project not found');
  const membership = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: project.workspaceId, userId } },
  });
  if (!membership) throw notFound('Project not found');
  if (rank(membership.role) < rank(minRole)) throw forbidden();
  return { project, membership };
}

export async function getTaskForUser(taskId, userId, minRole = 'GUEST') {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      project: { include: { workspace: true } },
      labels: { include: { label: true } },
      assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
      creator: { select: { id: true, name: true, email: true, avatarUrl: true } },
      _count: { select: { subtasks: true, comments: true } },
    },
  });
  if (!task || task.project.workspace.archived) throw notFound('Task not found');
  const membership = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: task.project.workspaceId, userId } },
  });
  if (!membership) throw notFound('Task not found');
  if (rank(membership.role) < rank(minRole)) throw forbidden();
  return { task, membership };
}

export async function assertWorkspaceMember(workspaceId, userId, message = 'User must be a member of this workspace') {
  const membership = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  });
  if (!membership) throw badRequest(message);
  return membership;
}

export async function nextTaskIdentifier(projectId) {
  return prisma.$transaction(async (tx) => {
    const project = await tx.project.update({
      where: { id: projectId },
      data: { taskCounter: { increment: 1 } },
      select: { key: true, taskCounter: true },
    });
    return `${project.key}-${project.taskCounter}`;
  });
}

export function slugify(name) {
  const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${base || 'workspace'}-${Math.random().toString(36).slice(2, 8)}`;
}
