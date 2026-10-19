import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';

export const invitationRouter = Router();

function maskEmail(email) {
  const [local, domain] = String(email).split('@');
  if (!domain) return '•••';
  const visible = local.slice(0, 1);
  return `${visible}${'•'.repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

invitationRouter.get('/:token', asyncHandler(async (req, res) => {
  const invitation = await prisma.workspaceInvitation.findUnique({
    where: { token: req.params.token },
    include: { workspace: { select: { id: true, name: true, color: true } } },
  });
  if (!invitation || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt < new Date()) {
    throw notFound('Invitation is invalid or has expired');
  }
  res.json({
    invitation: {
      email: maskEmail(invitation.email),
      role: invitation.role,
      workspace: invitation.workspace,
      expiresAt: invitation.expiresAt,
    },
  });
}));

invitationRouter.post('/:token/accept', requireAuth, asyncHandler(async (req, res) => {
  const invitation = await prisma.workspaceInvitation.findUnique({
    where: { token: req.params.token },
    include: { workspace: true },
  });
  if (!invitation || invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt < new Date()) {
    throw notFound('Invitation is invalid or has expired');
  }
  if (invitation.email !== req.user.email.toLowerCase()) {
    throw badRequest('This invitation was sent to a different email address');
  }
  const existing = await prisma.workspaceMembership.findUnique({
    where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: req.user.id } },
  });
  if (existing) throw conflict('You are already a member of this workspace');

  await prisma.$transaction([
    prisma.workspaceMembership.create({
      data: { workspaceId: invitation.workspaceId, userId: req.user.id, role: invitation.role },
    }),
    prisma.workspaceInvitation.update({
      where: { id: invitation.id },
      data: { acceptedAt: new Date() },
    }),
  ]);
  res.status(201).json({ workspace: { ...invitation.workspace, role: invitation.role } });
}));
