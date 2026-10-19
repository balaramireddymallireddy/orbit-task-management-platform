import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { conflict, notFound, forbidden } from '../../lib/errors.js';
import { getWorkspaceForUser } from '../../lib/access.js';

export const labelRouter = Router();
labelRouter.use(requireAuth);

const labelSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#64748b'),
});

labelRouter.patch('/:labelId', asyncHandler(async (req, res) => {
  const label = await prisma.label.findUnique({ where: { id: req.params.labelId } });
  if (!label) throw notFound('Label not found');
  await getWorkspaceForUser(label.workspaceId, req.user.id, 'MEMBER');
  const data = labelSchema.partial().parse(req.body);
  const updated = await prisma.label.update({ where: { id: label.id }, data });
  res.json({ label: updated });
}));

labelRouter.delete('/:labelId', asyncHandler(async (req, res) => {
  const label = await prisma.label.findUnique({ where: { id: req.params.labelId } });
  if (!label) throw notFound('Label not found');
  await getWorkspaceForUser(label.workspaceId, req.user.id, 'ADMIN');
  await prisma.label.delete({ where: { id: label.id } });
  res.status(204).end();
}));
