import { Server } from 'socket.io';
import { prisma } from './prisma.js';
import { logger } from './logger.js';
import { loadConfig } from './config.js';
import { getSessionMiddleware } from './session.js';

let io;

export function initSocket(server) {
  const config = loadConfig();
  io = new Server(server, {
    cors: {
      origin: config.corsOrigin,
      credentials: true,
    },
  });

  io.engine.use(getSessionMiddleware());

  io.use(async (socket, next) => {
    try {
      const req = socket.request;
      const userId = req.session?.userId;
      if (!userId) return next(new Error('Unauthorized'));
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user) return next(new Error('Unauthorized'));
      socket.data.userId = userId;
      next();
    } catch (err) {
      logger.error({ err }, 'Socket authentication error');
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    socket.join(`user:${userId}`);

    socket.on('workspace:subscribe', async (workspaceId, ack) => {
      try {
        const membership = await prisma.workspaceMembership.findUnique({
          where: { workspaceId_userId: { workspaceId, userId } },
        });
        if (membership) {
          socket.join(`workspace:${workspaceId}`);
          if (typeof ack === 'function') ack({ ok: true });
        } else if (typeof ack === 'function') {
          ack({ ok: false });
        }
      } catch (err) {
        logger.error({ err }, 'workspace:subscribe failed');
        if (typeof ack === 'function') ack({ ok: false });
      }
    });

    socket.on('workspace:unsubscribe', (workspaceId) => {
      socket.leave(`workspace:${workspaceId}`);
    });

    prisma.workspaceMembership
      .findMany({ where: { userId }, select: { workspaceId: true } })
      .then((memberships) => {
        for (const m of memberships) socket.join(`workspace:${m.workspaceId}`);
      })
      .catch((err) => logger.error({ err }, 'Failed to join workspace rooms'));
  });

  return io;
}

export function getIO() {
  return io;
}
