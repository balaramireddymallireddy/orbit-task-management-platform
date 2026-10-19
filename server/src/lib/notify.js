import { prisma } from './prisma.js';
import { getIO } from './socket.js';

export async function createNotification({ userId, type, title, body, link, taskId }) {
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId_category: { userId, category: type } },
  });
  if (pref && !pref.enabled) return null;
  const notification = await prisma.notification.create({
    data: { userId, type, title, body, link, taskId },
  });
  const io = getIO();
  if (io) io.to(`user:${userId}`).emit('notification:new', notification);
  return notification;
}
