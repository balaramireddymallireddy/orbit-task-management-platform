import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { getProjectForUser, getWorkspaceForUser } from '../../lib/access.js';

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

const REPORT_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const REPORT_PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'];

const overviewQuerySchema = z.object({
  workspaceId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  status: z.enum(REPORT_STATUSES).optional(),
  priority: z.enum(REPORT_PRIORITIES).optional(),
  days: z.coerce.number().int().min(7).max(90).default(30),
});

const exportQuerySchema = z.object({
  workspaceId: z.string().uuid(),
  projectId: z.string().uuid().optional(),
  status: z.enum(REPORT_STATUSES).optional(),
  priority: z.enum(REPORT_PRIORITIES).optional(),
});

const reportTaskSelect = {
  id: true,
  identifier: true,
  title: true,
  status: true,
  priority: true,
  dueDate: true,
  completedAt: true,
  project: { select: { id: true, name: true, key: true, color: true } },
  assignee: { select: { id: true, name: true, avatarUrl: true } },
};

reportRouter.get('/overview', asyncHandler(async (req, res) => {
  const query = overviewQuerySchema.parse(req.query);
  await getWorkspaceForUser(query.workspaceId, req.user.id);

  if (query.projectId) {
    const { project } = await getProjectForUser(query.projectId, req.user.id);
    if (project.workspaceId !== query.workspaceId) throw notFound('Project not found');
  }

  const now = new Date();
  const startOfToday = new Date(now); startOfToday.setUTCHours(0, 0, 0, 0);
  const endOfToday = new Date(startOfToday); endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);
  const dueSoonEnd = new Date(now); dueSoonEnd.setUTCDate(dueSoonEnd.getUTCDate() + 7);
  const upcomingEnd = new Date(now); upcomingEnd.setUTCDate(upcomingEnd.getUTCDate() + 14);
  const since = new Date(now); since.setUTCDate(since.getUTCDate() - (query.days - 1)); since.setUTCHours(0, 0, 0, 0);

  const scope = {
    project: { workspaceId: query.workspaceId },
    archived: false,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
  };
  const filtered = { ...scope, ...(query.status ? { status: query.status } : {}) };
  const active = query.status === 'DONE'
    ? null
    : (query.status ? { ...scope, status: query.status } : { ...scope, status: { not: 'DONE' } });
  const completedWhere = query.status && query.status !== 'DONE'
    ? null
    : { ...scope, status: 'DONE' };

  const counts = (where, extra = {}) => (where ? prisma.task.count({ where: { ...where, ...extra } }) : Promise.resolve(0));
  const lists = (where, extra = {}, options = {}) => (where
    ? prisma.task.findMany({ where: { ...where, ...extra }, select: reportTaskSelect, ...options })
    : Promise.resolve([]));

  const [
    total, completed, inProgress, overdue, dueSoon, dueToday,
    byStatusRows, byPriorityRows, completedRows,
    overdueList, upcomingList, recentlyCompletedList,
    overdueCount, upcomingCount, recentlyCompletedCount,
    projectStatusRows, projectOverdueRows, projects,
  ] = await Promise.all([
    prisma.task.count({ where: filtered }),
    query.status && query.status !== 'DONE' ? 0 : prisma.task.count({ where: { ...filtered, status: 'DONE' } }),
    query.status && query.status !== 'IN_PROGRESS' ? 0 : prisma.task.count({ where: { ...filtered, status: 'IN_PROGRESS' } }),
    counts(active, { dueDate: { lt: now } }),
    counts(active, { dueDate: { gte: now, lte: dueSoonEnd } }),
    counts(active, { dueDate: { gte: startOfToday, lt: endOfToday } }),
    prisma.task.groupBy({ by: ['status'], where: filtered, _count: true }),
    prisma.task.groupBy({ by: ['priority'], where: filtered, _count: true }),
    completedWhere
      ? prisma.task.findMany({ where: { ...completedWhere, completedAt: { gte: since } }, select: { completedAt: true } })
      : Promise.resolve([]),
    lists(active, { dueDate: { lt: now } }, { orderBy: { dueDate: 'asc' }, take: 12 }),
    lists(active, { dueDate: { gte: now, lte: upcomingEnd } }, { orderBy: { dueDate: 'asc' }, take: 12 }),
    lists(completedWhere, { completedAt: { gte: since } }, { orderBy: { completedAt: 'desc' }, take: 10 }),
    counts(active, { dueDate: { lt: now } }),
    counts(active, { dueDate: { gte: now, lte: upcomingEnd } }),
    counts(completedWhere, { completedAt: { gte: since } }),
    prisma.task.groupBy({ by: ['projectId', 'status'], where: filtered, _count: true }),
    active
      ? prisma.task.groupBy({ by: ['projectId'], where: { ...active, dueDate: { lt: now } }, _count: true })
      : Promise.resolve([]),
    prisma.project.findMany({
      where: { workspaceId: query.workspaceId, archived: false, ...(query.projectId ? { id: query.projectId } : {}) },
      select: { id: true, name: true, key: true, color: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  const byStatus = Object.fromEntries(REPORT_STATUSES.map((s) => [s, 0]));
  for (const row of byStatusRows) byStatus[row.status] = row._count;

  const byPriority = Object.fromEntries(REPORT_PRIORITIES.map((p) => [p, 0]));
  for (const row of byPriorityRows) byPriority[row.priority] = row._count;

  const trend = new Map();
  for (let i = 0; i < query.days; i++) {
    const d = new Date(since); d.setUTCDate(d.getUTCDate() + i);
    trend.set(d.toISOString().slice(0, 10), 0);
  }
  for (const task of completedRows) {
    if (!task.completedAt) continue;
    const key = task.completedAt.toISOString().slice(0, 10);
    if (trend.has(key)) trend.set(key, trend.get(key) + 1);
  }
  const completionTrend = [...trend.entries()].map(([date, count]) => ({ date, count }));

  const projectStatus = new Map();
  for (const row of projectStatusRows) {
    if (!projectStatus.has(row.projectId)) projectStatus.set(row.projectId, {});
    projectStatus.get(row.projectId)[row.status] = row._count;
  }
  const projectOverdue = new Map(projectOverdueRows.map((row) => [row.projectId, row._count]));

  const projectProgress = projects.map((project) => {
    const statuses = projectStatus.get(project.id) || {};
    const projectTotal = Object.values(statuses).reduce((sum, value) => sum + value, 0);
    const projectCompleted = statuses.DONE || 0;
    return {
      ...project,
      total: projectTotal,
      completed: projectCompleted,
      overdue: projectOverdue.get(project.id) || 0,
      completionRate: projectTotal ? Math.round((projectCompleted / projectTotal) * 100) : null,
    };
  }).sort((a, b) => {
    if (b.overdue !== a.overdue) return b.overdue - a.overdue;
    const aRate = a.completionRate ?? 101;
    const bRate = b.completionRate ?? 101;
    if (aRate !== bRate) return aRate - bRate;
    return b.total - a.total;
  });

  const attention = (query.status && query.status !== 'DONE' ? [] : projectProgress)
    .filter((project) => project.overdue > 0 || (project.total > 0 && project.completionRate < 50))
    .slice(0, 8);

  res.json({
    range: { days: query.days, since: since.toISOString(), until: now.toISOString() },
    filters: {
      projectId: query.projectId || null,
      status: query.status || null,
      priority: query.priority || null,
    },
    summary: {
      total,
      completed,
      inProgress,
      overdue,
      dueSoon,
      dueToday,
      completionRate: total ? Math.round((completed / total) * 100) : null,
    },
    byStatus,
    byPriority,
    completionTrend,
    projectProgress,
    attention,
    lists: {
      overdue: overdueList,
      upcoming: upcomingList,
      recentlyCompleted: recentlyCompletedList,
    },
    counts: {
      overdue: overdueCount,
      upcoming: upcomingCount,
      recentlyCompleted: recentlyCompletedCount,
    },
  });
}));

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

reportRouter.get('/export', asyncHandler(async (req, res) => {
  const { workspaceId, projectId, status, priority } = exportQuerySchema.parse(req.query);
  await getWorkspaceForUser(workspaceId, req.user.id);

  if (projectId) {
    const { project } = await getProjectForUser(projectId, req.user.id);
    if (project.workspaceId !== workspaceId) throw notFound('Project not found');
  }

  const tasks = await prisma.task.findMany({
    where: {
      project: { workspaceId },
      archived: false,
      ...(projectId ? { projectId } : {}),
      ...(status ? { status } : {}),
      ...(priority ? { priority } : {}),
    },
    include: {
      project: { select: { name: true, key: true } },
      assignee: { select: { name: true, email: true } },
      creator: { select: { name: true } },
    },
    orderBy: [{ projectId: 'asc' }, { position: 'asc' }],
    take: 10000,
  });

  const columns = [
    'identifier', 'title', 'project', 'status', 'priority', 'type',
    'assignee_name', 'assignee_email', 'creator_name',
    'start_date', 'due_date', 'estimate', 'created_at', 'completed_at',
  ];
  const rows = tasks.map((t) => [
    t.identifier,
    t.title,
    t.project?.name,
    t.status,
    t.priority,
    t.type,
    t.assignee?.name,
    t.assignee?.email,
    t.creator?.name,
    t.startDate ? t.startDate.toISOString() : '',
    t.dueDate ? t.dueDate.toISOString() : '',
    t.estimate,
    t.createdAt.toISOString(),
    t.completedAt ? t.completedAt.toISOString() : '',
  ]);

  const csv = [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const filename = `orbit-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(`\uFEFF${csv}\r\n`);
}));
