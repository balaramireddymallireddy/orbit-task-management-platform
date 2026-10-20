import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { notFound } from '../../lib/errors.js';

export const notificationRouter = Router();
notificationRouter.use(requireAuth);

const CATEGORIES = ['task.assigned', 'comment.mention', 'comment.created', 'task.dueSoon', 'task.overdue', 'member.role_changed', 'member.invited'];

notificationRouter.get('/', asyncHandler(async (req, res) => {
  const [notifications, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.notification.count({ where: { userId: req.user.id, readAt: null } }),
  ]);
  res.json({ notifications, unreadCount: unread });
}));

notificationRouter.patch('/:notificationId/read', asyncHandler(async (req, res) => {
  const notification = await prisma.notification.findUnique({ where: { id: req.params.notificationId } });
  if (!notification || notification.userId !== req.user.id) throw notFound('Notification not found');
  if (notification.readAt) return res.json({ notification });
  const updated = await prisma.notification.update({
    where: { id: notification.id },
    data: { readAt: new Date() },
  });
  res.json({ notification: updated });
}));

notificationRouter.post('/read-all', asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  res.status(204).end();
}));

notificationRouter.get('/preferences', asyncHandler(async (req, res) => {
  const prefs = await prisma.notificationPreference.findMany({ where: { userId: req.user.id } });
  const map = {};
  for (const cat of CATEGORIES) {
    map[cat] = prefs.find((p) => p.category === cat)?.enabled ?? true;
  }
  res.json({ preferences: map });
}));

notificationRouter.patch('/preferences', asyncHandler(async (req, res) => {
  const { preferences } = z.object({
    preferences: z.record(z.boolean()),
  }).parse(req.body);
  for (const [category, enabled] of Object.entries(preferences)) {
    if (!CATEGORIES.includes(category)) continue;
    await prisma.notificationPreference.upsert({
      where: { userId_category: { userId: req.user.id, category } },
      update: { enabled },
      create: { userId: req.user.id, category, enabled },
    });
  }
  res.status(204).end();
}));
