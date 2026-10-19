import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { getTaskForUser } from '../../lib/access.js';

export const commentRouter = Router();
commentRouter.use(requireAuth);

commentRouter.patch('/:commentId', asyncHandler(async (req, res) => {
  const comment = await prisma.taskComment.findUnique({ where: { id: req.params.commentId } });
  if (!comment) throw notFound('Comment not found');
  await getTaskForUser(comment.taskId, req.user.id);
  const { body } = z.object({ body: z.string().trim().min(1).max(5000) }).parse(req.body);
  if (comment.authorId !== req.user.id) throw badRequest('You can only edit your own comments');
  const updated = await prisma.taskComment.update({
    where: { id: comment.id },
    data: { body, editedAt: new Date() },
  });
  res.json({ comment: updated });
}));

commentRouter.delete('/:commentId', asyncHandler(async (req, res) => {
  const comment = await prisma.taskComment.findUnique({ where: { id: req.params.commentId } });
  if (!comment) throw notFound('Comment not found');
  const { membership } = await getTaskForUser(comment.taskId, req.user.id);
  const canDelete = comment.authorId === req.user.id || ['OWNER', 'ADMIN'].includes(membership.role);
  if (!canDelete) throw badRequest('You cannot delete this comment');
  await prisma.taskComment.delete({ where: { id: comment.id } });
  res.status(204).end();
}));
