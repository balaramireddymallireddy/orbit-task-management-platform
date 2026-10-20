import { Router } from 'express';
import { z } from 'zod';
import argon2 from 'argon2';
import crypto from 'crypto';
import { prisma } from '../../lib/prisma.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, unauthorized, conflict } from '../../lib/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { invalidateUserSessions } from '../../lib/sessions.js';
import { deleteAccount } from '../../lib/accountDeletion.js';
import { disconnectSession, disconnectUser } from '../../lib/socket.js';

export const authRouter = Router();

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.string().trim().toLowerCase().email('Valid email required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

function publicUser(user) {
  const { password, ...rest } = user;
  return rest;
}

authRouter.post('/register', asyncHandler(async (req, res) => {
  const { name, email, password } = registerSchema.parse(req.body);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw conflict('An account with this email already exists');
  const hashed = await argon2.hash(password, { type: argon2.argon2id });
  const user = await prisma.user.create({ data: { name, email, password: hashed } });
  await regenerateSession(req);
  req.session.userId = user.id;
  res.status(201).json({ user: publicUser(user) });
}));

authRouter.post('/login', asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw unauthorized('Invalid email or password');
  const valid = await argon2.verify(user.password, password);
  if (!valid) throw unauthorized('Invalid email or password');
  await regenerateSession(req);
  req.session.userId = user.id;
  res.json({ user: publicUser(user) });
}));

authRouter.post('/logout', asyncHandler(async (req, res) => {
  const sessionId = req.sessionID;
  await new Promise((resolve, reject) =>
    req.session.destroy((err) => (err ? reject(err) : resolve()))
  );
  disconnectSession(sessionId, { expired: true });
  res.clearCookie('sid');
  res.status(204).end();
}));

authRouter.get('/me', requireAuth, asyncHandler(async (req, res) => {
  res.json({ user: publicUser(req.user) });
}));

authRouter.patch('/me', requireAuth, asyncHandler(async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    timezone: z.string().max(64).optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    dateFormat: z.string().max(32).optional(),
    avatarUrl: z.string().url().nullable().optional(),
  });
  const data = schema.parse(req.body);
  const user = await prisma.user.update({ where: { id: req.user.id }, data });
  res.json({ user: publicUser(user) });
}));

authRouter.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8),
  }).parse(req.body);
  const valid = await argon2.verify(req.user.password, currentPassword);
  if (!valid) throw badRequest('Current password is incorrect');
  const hashed = await argon2.hash(newPassword, { type: argon2.argon2id });
  await prisma.user.update({ where: { id: req.user.id }, data: { password: hashed } });
  await regenerateSession(req);
  await invalidateUserSessions(req.user.id);
  disconnectUser(req.user.id);
  req.session.userId = req.user.id;
  res.status(204).end();
}));

authRouter.post('/forgot-password', asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string().email().toLowerCase() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
  }
  res.json({ message: 'If that account exists, a reset link has been sent.' });
}));

authRouter.post('/reset-password', asyncHandler(async (req, res) => {
  const { token, password } = z.object({
    token: z.string().min(1),
    password: z.string().min(8),
  }).parse(req.body);
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw badRequest('Invalid or expired reset token');
  }
  const hashed = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { password: hashed } }),
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  await invalidateUserSessions(record.userId);
  disconnectUser(record.userId, { expired: true });
  res.status(204).end();
}));

authRouter.delete('/account', requireAuth, asyncHandler(async (req, res) => {
  const userId = req.user.id;
  await deleteAccount(userId);
  disconnectUser(userId, { expired: true });
  req.session.destroy(() => {
    res.clearCookie('sid');
    res.status(204).end();
  });
}));
