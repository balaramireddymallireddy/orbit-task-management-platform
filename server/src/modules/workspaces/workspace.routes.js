import { Router } from 'express';
import { z } from 'zod';
import crypto from 'crypto';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { assertWorkspaceMember, getWorkspaceForUser, rank, slugify } from '../../lib/access.js';
import { recordActivity } from '../../lib/activity.js';
import { evictWorkspace, evictWorkspaceMember } from '../../lib/socket.js';
import { createNotification, emitNotification } from '../../lib/notify.js';

const projectCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  key: z.string().trim().regex(/^[A-Z][A-Z0-9]{1,9}$/),
  description: z.string().max(1000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  icon: z.string().max(40).optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']).optional(),
  leadId: z.string().uuid().nullable().optional(),
  startDate: z.coerce.date().nullable().optional(),
  targetDate: z.coerce.date().nullable().optional(),
});

const labelCreateSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
});

const savedViewScalar = z.union([z.string().max(200), z.number(), z.boolean()]);
const savedViewFiltersSchema = z
  .record(z.union([savedViewScalar, z.array(savedViewScalar).max(20)]))
  .refine((value) => Object.keys(value).length <= 12, 'Too many filter keys');

export const workspaceRouter = Router();
workspaceRouter.use(requireAuth);

workspaceRouter.get('/', asyncHandler(async (req, res) => {
  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId: req.user.id, workspace: { archived: false } },
    include: { workspace: { include: { _count: { select: { projects: true, memberships: true } } } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({
    workspaces: memberships.map((m) => ({ ...m.workspace, role: m.role })),
  });
}));

workspaceRouter.post('/', asyncHandler(async (req, res) => {
  const { name, color } = z.object({
    name: z.string().trim().min(1).max(80),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }).parse(req.body);
  const workspace = await prisma.workspace.create({
    data: {
      name,
      slug: slugify(name),
      color,
      ownerId: req.user.id,
      memberships: { create: { userId: req.user.id, role: 'OWNER' } },
    },
  });
  res.status(201).json({ workspace: { ...workspace, role: 'OWNER' } });
}));

workspaceRouter.get('/:workspaceId', asyncHandler(async (req, res) => {
  const membership = await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const workspace = await prisma.workspace.findUnique({
    where: { id: req.params.workspaceId },
    include: { _count: { select: { projects: true, memberships: true } } },
  });
  res.json({ workspace: { ...workspace, role: membership.role } });
}));

workspaceRouter.patch('/:workspaceId', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const data = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }).parse(req.body);
  const workspace = await prisma.workspace.update({ where: { id: req.params.workspaceId }, data });
  res.json({ workspace });
}));

workspaceRouter.post('/:workspaceId/archive', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'OWNER');
  await prisma.workspace.update({ where: { id: req.params.workspaceId }, data: { archived: true } });
  evictWorkspace(req.params.workspaceId);
  res.status(204).end();
}));

workspaceRouter.get('/:workspaceId/members', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const members = await prisma.workspaceMembership.findMany({
    where: { workspaceId: req.params.workspaceId },
    include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ members });
}));

workspaceRouter.patch('/:workspaceId/members/:userId', asyncHandler(async (req, res) => {
  const membership = await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const { role } = z.object({ role: z.enum(['ADMIN', 'MEMBER', 'GUEST']) }).parse(req.body);
  const target = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: req.params.workspaceId, userId: req.params.userId } },
  });
  if (!target) throw notFound('Member not found');
  if (target.role === 'OWNER') throw forbidden('Cannot change the owner role');
  if (rank(membership.role) <= rank(target.role)) throw forbidden('Cannot modify a member with equal or higher role');
  if (target.role === role) {
    const member = await prisma.workspaceMembership.findUnique({
      where: { id: target.id },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    return res.json({ member });
  }
  const { updated, notification } = await prisma.$transaction(async (tx) => {
    const updated = await tx.workspaceMembership.update({
      where: { id: target.id },
      data: { role },
      include: { user: { select: { id: true, name: true, email: true } } },
    });
    await recordActivity({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      type: 'member.role_changed',
      metadata: { userId: target.userId, role },
    }, { tx });
    let notification = null;
    if (target.userId !== req.user.id) {
      notification = await createNotification({
        userId: target.userId,
        type: 'member.role_changed',
        title: `Your role in ${membership.workspace.name} changed`,
        body: `You are now ${role.toLowerCase()} in this workspace.`,
        link: '/settings/members',
      }, { tx });
    }
    return { updated, notification };
  });
  emitNotification(notification);
  res.json({ member: updated });
}));

workspaceRouter.delete('/:workspaceId/members/:userId', asyncHandler(async (req, res) => {
  const membership = await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const target = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: req.params.workspaceId, userId: req.params.userId } },
  });
  if (!target) throw notFound('Member not found');
  if (target.role === 'OWNER') throw forbidden('Cannot remove the workspace owner');
  if (rank(membership.role) <= rank(target.role)) throw forbidden('Cannot remove a member with equal or higher role');
  await prisma.$transaction([
    prisma.taskWatcher.deleteMany({
      where: {
        userId: target.userId,
        task: { project: { workspaceId: req.params.workspaceId } },
      },
    }),
    prisma.workspaceMembership.delete({ where: { id: target.id } }),
  ]);
  evictWorkspaceMember(target.userId, req.params.workspaceId);
  res.status(204).end();
}));

workspaceRouter.post('/:workspaceId/transfer-ownership', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'OWNER');
  const { userId } = z.object({ userId: z.string().uuid() }).parse(req.body);
  const target = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: req.params.workspaceId, userId } },
  });
  if (!target) throw notFound('Member not found');
  await prisma.$transaction([
    prisma.workspace.update({ where: { id: req.params.workspaceId }, data: { ownerId: userId } }),
    prisma.workspaceMembership.update({ where: { id: target.id }, data: { role: 'OWNER' } }),
    prisma.workspaceMembership.update({
      where: { workspaceId_userId: { workspaceId: req.params.workspaceId, userId: req.user.id } },
      data: { role: 'ADMIN' },
    }),
  ]);
  res.status(204).end();
}));

workspaceRouter.get('/:workspaceId/invitations', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const invitations = await prisma.workspaceInvitation.findMany({
    where: { workspaceId: req.params.workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ invitations });
}));

workspaceRouter.post('/:workspaceId/invitations', asyncHandler(async (req, res) => {
  const membership = await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const { email, role } = z.object({
    email: z.string().email().toLowerCase(),
    role: z.enum(['ADMIN', 'MEMBER', 'GUEST']).default('MEMBER'),
  }).parse(req.body);

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    const existingMembership = await prisma.workspaceMembership.findUnique({
      where: { workspaceId_userId: { workspaceId: req.params.workspaceId, userId: existingUser.id } },
    });
    if (existingMembership) throw conflict('This user is already a member');
  }

  const pending = await prisma.workspaceInvitation.findFirst({
    where: { workspaceId: req.params.workspaceId, email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  });
  if (pending) throw conflict('An invitation has already been sent to this email');

  const { invitation, notification } = await prisma.$transaction(async (tx) => {
    const invitation = await tx.workspaceInvitation.create({
      data: {
        workspaceId: req.params.workspaceId,
        email,
        role,
        token: crypto.randomBytes(24).toString('hex'),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        inviterId: req.user.id,
      },
    });
    await recordActivity({
      workspaceId: req.params.workspaceId,
      actorId: req.user.id,
      type: 'member.invited',
      metadata: { email, role },
    }, { tx });
    let notification = null;
    if (existingUser) {
      notification = await createNotification({
        userId: existingUser.id,
        type: 'member.invited',
        title: `You were invited to ${membership.workspace.name}`,
        body: `Join as ${role.toLowerCase()} using your invitation link.`,
        link: `/invite/${invitation.token}`,
      }, { tx });
    }
    return { invitation, notification };
  });
  emitNotification(notification);
  res.status(201).json({ invitation });
}));

workspaceRouter.delete('/:workspaceId/invitations/:invitationId', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'ADMIN');
  const { count } = await prisma.workspaceInvitation.updateMany({
    where: {
      id: req.params.invitationId,
      workspaceId: req.params.workspaceId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
  if (count === 0) throw notFound('Invitation not found');
  await recordActivity({
    workspaceId: req.params.workspaceId,
    actorId: req.user.id,
    type: 'member.invitation_revoked',
    metadata: { invitationId: req.params.invitationId },
  });
  res.status(204).end();
}));

workspaceRouter.get('/:workspaceId/activity', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const limit = Math.min(Number(req.query.limit) || 30, 100);
  const events = await prisma.activityEvent.findMany({
    where: { workspaceId: req.params.workspaceId },
    include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  res.json({ events });
}));

workspaceRouter.get('/:workspaceId/saved-views', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const views = await prisma.savedView.findMany({ where: { workspaceId: req.params.workspaceId } });
  res.json({ views });
}));

workspaceRouter.post('/:workspaceId/saved-views', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const { name, filters, isShared } = z.object({
    name: z.string().trim().min(1).max(60),
    filters: savedViewFiltersSchema,
    isShared: z.boolean().default(false),
  }).parse(req.body);
  const view = await prisma.savedView.create({
    data: { workspaceId: req.params.workspaceId, name, filters, isShared },
  });
  res.status(201).json({ view });
}));

workspaceRouter.get('/:workspaceId/projects', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const includeArchived = req.query.includeArchived === 'true';
  const projects = await prisma.project.findMany({
    where: { workspaceId: req.params.workspaceId, ...(includeArchived ? {} : { archived: false }) },
    include: { lead: { select: { id: true, name: true, avatarUrl: true } }, _count: { select: { tasks: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ projects });
}));

workspaceRouter.post('/:workspaceId/projects', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'MEMBER');
  const payload = projectCreateSchema.parse(req.body);
  if (payload.leadId) {
    await assertWorkspaceMember(req.params.workspaceId, payload.leadId, 'Project lead must be a member of this workspace');
  }
  const existing = await prisma.project.findUnique({
    where: { workspaceId_key: { workspaceId: req.params.workspaceId, key: payload.key } },
  });
  if (existing) throw conflict('A project with this key already exists');
  const project = await prisma.project.create({
    data: { ...payload, workspaceId: req.params.workspaceId },
    include: { lead: { select: { id: true, name: true, avatarUrl: true } } },
  });
  await prisma.projectMembership.create({ data: { projectId: project.id, userId: req.user.id } });
  await recordActivity({
    workspaceId: req.params.workspaceId,
    actorId: req.user.id,
    type: 'project.created',
    metadata: { projectId: project.id, name: project.name, key: project.key },
  });
  res.status(201).json({ project });
}));

workspaceRouter.get('/:workspaceId/labels', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id);
  const labels = await prisma.label.findMany({
    where: { workspaceId: req.params.workspaceId },
    orderBy: { name: 'asc' },
  });
  res.json({ labels });
}));

workspaceRouter.post('/:workspaceId/labels', asyncHandler(async (req, res) => {
  await getWorkspaceForUser(req.params.workspaceId, req.user.id, 'MEMBER');
  const data = labelCreateSchema.parse(req.body);
  const existing = await prisma.label.findUnique({
    where: { workspaceId_name: { workspaceId: req.params.workspaceId, name: data.name } },
  });
  if (existing) throw conflict('A label with this name already exists');
  const label = await prisma.label.create({ data: { ...data, workspaceId: req.params.workspaceId } });
  res.status(201).json({ label });
}));
