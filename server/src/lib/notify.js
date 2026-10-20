import { prisma } from './prisma.js';
import { getIO } from './socket.js';

export function emitNotification(notification) {
  if (!notification) return;
  const io = getIO();
  if (io) io.to(`user:${notification.userId}`).emit('notification:new', notification);
}

export async function createNotification({ userId, type, title, body, link, taskId }, { tx } = {}) {
  const db = tx ?? prisma;
  const pref = await db.notificationPreference.findUnique({
    where: { userId_category: { userId, category: type } },
  });
  if (pref && !pref.enabled) return null;
  const notification = await db.notification.create({
    data: { userId, type, title, body, link, taskId },
  });
  if (!tx) emitNotification(notification);
  return notification;
}
