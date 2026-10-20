import { Server } from 'socket.io';
import { z } from 'zod';
import { prisma } from './prisma.js';
import { logger } from './logger.js';
import { loadConfig } from './config.js';
import { getSessionMiddleware } from './session.js';

const workspaceIdSchema = z.string().uuid();
const SESSION_CHECK_DEFAULT_MS = 60_000;

let io;

function normalizeOrigin(value) {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

function originAllowed(origin, allowedOrigins) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  return !!normalized && allowedOrigins.includes(normalized);
}

function reloadSession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.reload !== 'function') return resolve();
    req.session.reload((err) => (err ? reject(err) : resolve()));
  });
}

async function validateSession(socket, { reload = false } = {}) {
  try {
    const req = socket.request;
    if (reload) await reloadSession(req);
    const userId = req.session?.userId;
    if (!userId || userId !== socket.data.userId) return false;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    return !!user;
  } catch {
    return false;
  }
}

async function revalidateWorkspaceRooms(socket) {
  const workspaceIds = [...socket.rooms]
    .filter((room) => room.startsWith('workspace:'))
    .map((room) => room.slice('workspace:'.length));
  if (!workspaceIds.length) return;
  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId: socket.data.userId, workspaceId: { in: workspaceIds } },
    select: { workspaceId: true, workspace: { select: { archived: true } } },
  });
  const allowed = new Set(
    memberships.filter((membership) => !membership.workspace.archived).map((membership) => membership.workspaceId)
  );
  for (const workspaceId of workspaceIds) {
    if (!allowed.has(workspaceId)) socket.leave(`workspace:${workspaceId}`);
  }
}

function expireSocket(socket) {
  if (!socket.connected) return;
  socket.emit('session:expired');
  socket.disconnect(true);
}

function ackResult(ack, result) {
  if (typeof ack === 'function') ack(result);
}

export function initSocket(server) {
  const config = loadConfig();
  const sessionCheckMs = Math.max(Number(process.env.SOCKET_SESSION_CHECK_MS) || SESSION_CHECK_DEFAULT_MS, 1_000);

  io = new Server(server, {
    cors: {
      origin: config.allowedOrigins,
      credentials: true,
    },
    allowRequest: (req, callback) => {
      if (!originAllowed(req.headers.origin, config.allowedOrigins)) {
        return callback('Origin not allowed', false);
      }
      return callback(null, true);
    },
  });

  io.engine.use(getSessionMiddleware());

  io.use(async (socket, next) => {
    try {
      const req = socket.request;
      const userId = req.session?.userId;
      if (!userId) {
        const err = new Error('Unauthorized');
        err.data = { code: 'UNAUTHORIZED' };
        return next(err);
      }
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!user) {
        const err = new Error('Unauthorized');
        err.data = { code: 'UNAUTHORIZED' };
        return next(err);
      }
      socket.data.userId = userId;
      socket.data.sessionId = req.sessionID;
      next();
    } catch (err) {
      logger.error({ err }, 'Socket authentication error');
      const authError = new Error('Unauthorized');
      authError.data = { code: 'UNAUTHORIZED' };
      next(authError);
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    socket.join(`user:${userId}`);

    const interval = setInterval(async () => {
      try {
        const valid = await validateSession(socket, { reload: true });
        if (!valid) return expireSocket(socket);
        await revalidateWorkspaceRooms(socket);
      } catch (err) {
        logger.error({ err }, 'Socket authorization refresh failed');
      }
    }, sessionCheckMs);
    interval.unref?.();

    socket.on('workspace:subscribe', async (workspaceId, ack) => {
      const parsed = workspaceIdSchema.safeParse(workspaceId);
      if (!parsed.success) return ackResult(ack, { ok: false, code: 'INVALID_WORKSPACE' });

      const sessionValid = await validateSession(socket, { reload: true });
      if (!sessionValid) {
        ackResult(ack, { ok: false, code: 'UNAUTHORIZED' });
        return expireSocket(socket);
      }

      try {
        const membership = await prisma.workspaceMembership.findUnique({
          where: { workspaceId_userId: { workspaceId: parsed.data, userId } },
          include: { workspace: { select: { archived: true } } },
        });
        if (!membership || membership.workspace.archived) {
          return ackResult(ack, { ok: false });
        }
        socket.join(`workspace:${parsed.data}`);
        return ackResult(ack, { ok: true });
      } catch (err) {
        logger.error({ err }, 'workspace:subscribe failed');
        return ackResult(ack, { ok: false });
      }
    });

    socket.on('workspace:unsubscribe', (workspaceId) => {
      const parsed = workspaceIdSchema.safeParse(workspaceId);
      if (parsed.success) socket.leave(`workspace:${parsed.data}`);
    });

    socket.on('disconnect', () => clearInterval(interval));
  });

  return io;
}

export function getIO() {
  return io;
}

export async function revalidateSocketAuthorization(socket) {
  const valid = await validateSession(socket, { reload: true });
  if (!valid) {
    expireSocket(socket);
    return false;
  }
  await revalidateWorkspaceRooms(socket);
  return true;
}

export function disconnectSession(sessionId, { expired = true } = {}) {
  if (!io || !sessionId) return 0;
  let count = 0;
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.sessionId !== sessionId) continue;
    if (expired) socket.emit('session:expired');
    socket.disconnect(true);
    count += 1;
  }
  return count;
}

export function evictWorkspaceMember(userId, workspaceId) {
  if (!io || !userId || !workspaceId) return 0;
  const room = `workspace:${workspaceId}`;
  let count = 0;
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.userId !== userId || !socket.rooms.has(room)) continue;
    socket.leave(room);
    count += 1;
  }
  return count;
}

export function evictWorkspace(workspaceId) {
  if (!io || !workspaceId) return 0;
  const room = `workspace:${workspaceId}`;
  let count = 0;
  for (const socket of io.sockets.sockets.values()) {
    if (!socket.rooms.has(room)) continue;
    socket.leave(room);
    count += 1;
  }
  return count;
}

export function disconnectUser(userId, { expired = false, exceptSessionId } = {}) {
  if (!io || !userId) return 0;
  let count = 0;
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.userId !== userId) continue;
    if (exceptSessionId && socket.data.sessionId === exceptSessionId) continue;
    if (expired) socket.emit('session:expired');
    socket.disconnect(true);
    count += 1;
  }
  return count;
}
