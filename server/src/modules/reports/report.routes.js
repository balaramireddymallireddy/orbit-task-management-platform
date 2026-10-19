import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest } from '../../lib/errors.js';
import { getWorkspaceForUser } from '../../lib/access.js';

export const reportRouter = Router();
reportRouter.use(requireAuth);

async function workspaceTaskFilter(workspaceId, userId, extra = {}) {
  await getWorkspaceForUser(workspaceId, userId);
  return { project: { workspaceId }, archived: false, ...extra };
}

reportRouter.get('/dashboard', asyncHandler(async (req, res) => {
  const workspaceId = req.query.workspaceId;
  if (!workspaceId) throw badRequest('workspaceId is required');
  await getWorkspaceForUser(workspaceId, req.user.id);
  const base = { project: { workspaceId }, archived: false };
  const now = new Date();
  const startOfToday = new Date(now); startOfToday.setUTCHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday); endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);

  const [assigned, created, dueToday, overdue, completed, total, byStatus, byPriority, upcoming] = await Promise.all([
    prisma.task.count({ where: { ...base, assigneeId: req.user.id, status: { not: 'DONE' } } }),
    prisma.task.count({ where: { ...base, creatorId: req.user.id } }),
    prisma.task.count({ where: { ...base, dueDate: { gte: startOfToday, lt: endOfToday }, status: { not: 'DONE' } } }),
    prisma.task.count({ where: { ...base, dueDate: { lt: now }, status: { not: 'DONE' } } }),
    prisma.task.count({ where: { ...base, status: 'DONE' } }),
    prisma.task.count({ where: base }),
    prisma.task.groupBy({ by: ['status'], where: base, _count: true }),
    prisma.task.groupBy({ by: ['priority'], where: base, _count: true }),
    prisma.task.findMany({
      where: { ...base, dueDate: { gte: now }, status: { not: 'DONE' } },
      include: { project: { select: { id: true, name: true, key: true } }, assignee: { select: { id: true, name: true } } },
      orderBy: { dueDate: 'asc' },
      take: 8,
    }),
  ]);

  // completion trend over last 14 days
  const since = new Date(now); since.setUTCDate(since.getUTCDate() - 13); since.setUTCHours(0,0,0,0);
  const completedTasks = await prisma.task.findMany({
    where: { ...base, completedAt: { gte: since } },
    select: { completedAt: true },
  });
  const trendMap = {};
  for (let i = 0; i < 14; i++) {
    const d = new Date(since); d.setUTCDate(d.getUTCDate() + i);
    trendMap[d.toISOString().slice(0, 10)] = 0;
  }
  for (const t of completedTasks) {
    const key = t.completedAt.toISOString().slice(0, 10);
    if (key in trendMap) trendMap[key]++;
  }
  const completionTrend = Object.entries(trendMap).map(([date, count]) => ({ date, count }));

  // team workload
  const workload = await prisma.task.groupBy({
    by: ['assigneeId'],
    where: { ...base, assigneeId: { not: null }, status: { not: 'DONE' } },
    _count: true,
  });
  const userIds = workload.map((w) => w.assigneeId);
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const teamWorkload = workload.map((w) => ({ userId: w.assigneeId, name: userMap[w.assigneeId] || 'Unknown', count: w._count }));

  res.json({
    summary: { assigned, created, dueToday, overdue, completed, total },
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    byPriority: Object.fromEntries(byPriority.map((p) => [p.priority, p._count])),
    upcoming,
    completionTrend,
    teamWorkload,
    completionRate: total ? Math.round((completed / total) * 100) : 0,
  });
}));

reportRouter.get('/completion', asyncHandler(async (req, res) => {
  const workspaceId = req.query.workspaceId;
  if (!workspaceId) throw badRequest('workspaceId is required');
  const base = await workspaceTaskFilter(workspaceId, req.user.id);
  const now = new Date();
  const since = new Date(now); since.setUTCDate(since.getUTCDate() - 29); since.setUTCHours(0,0,0,0);
  const created = await prisma.task.findMany({ where: { ...base, createdAt: { gte: since } }, select: { createdAt: true } });
  const completed = await prisma.task.findMany({ where: { ...base, completedAt: { gte: since } }, select: { completedAt: true } });
  const days = {};
  for (let i = 0; i < 30; i++) {
    const d = new Date(since); d.setUTCDate(d.getUTCDate() + i);
    days[d.toISOString().slice(0, 10)] = { created: 0, completed: 0 };
  }
  for (const t of created) { const k = t.createdAt.toISOString().slice(0,10); if (days[k]) days[k].created++; }
  for (const t of completed) { const k = t.completedAt.toISOString().slice(0,10); if (days[k]) days[k].completed++; }
  res.json({ series: Object.entries(days).map(([date, v]) => ({ date, ...v })) });
}));

reportRouter.get('/workload', asyncHandler(async (req, res) => {
  const workspaceId = req.query.workspaceId;
  if (!workspaceId) throw badRequest('workspaceId is required');
  const base = await workspaceTaskFilter(workspaceId, req.user.id);
  const workload = await prisma.task.groupBy({
    by: ['assigneeId', 'status'],
    where: { ...base, assigneeId: { not: null } },
    _count: true,
  });
  const userIds = [...new Set(workload.map((w) => w.assigneeId))];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const userMap = Object.fromEntries(users.map((u) => [u.id, u.name]));
  const result = {};
  for (const w of workload) {
    if (!result[w.assigneeId]) result[w.assigneeId] = { userId: w.assigneeId, name: userMap[w.assigneeId], statuses: {}, total: 0 };
    result[w.assigneeId].statuses[w.status] = w._count;
    result[w.assigneeId].total += w._count;
  }
  res.json({ workload: Object.values(result) });
}));
