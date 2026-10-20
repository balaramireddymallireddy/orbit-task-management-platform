import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];
const known = () => emails.filter(Boolean);
const daysFromNow = (days) => new Date(Date.now() + days * 86_400_000);

async function register(name = 'User') {
  const email = `reports_${rnd()}@test.dev`;
  emails.push(email);
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ name, email, password: pw });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user, email };
}

async function createWorkspace(agent, name = 'Workspace') {
  const res = await agent.post('/api/v1/workspaces').send({ name });
  expect(res.status).toBe(201);
  return res.body.workspace;
}

async function createProject(agent, workspaceId, key) {
  const res = await agent.post(`/api/v1/workspaces/${workspaceId}/projects`).send({ name: `Project ${key}`, key });
  expect(res.status).toBe(201);
  return res.body.project;
}

let position = 0;
async function createTask({ project, creatorId, identifier, status = 'TODO', priority = 'NONE', dueDate = null, completedAt = null, archived = false }) {
  position += 1;
  return prisma.task.create({
    data: {
      identifier,
      projectId: project.id,
      title: `Task ${identifier}`,
      status,
      priority,
      dueDate,
      completedAt,
      archived,
      creatorId,
      position,
    },
  });
}

async function seed() {
  const owner = await register('Report Owner');
  const workspace = await createWorkspace(owner.agent, 'Reports WS');
  const alpha = await createProject(owner.agent, workspace.id, 'ALP');
  const beta = await createProject(owner.agent, workspace.id, 'BET');
  const empty = await createProject(owner.agent, workspace.id, 'EMP');

  const doneAlpha = await createTask({ project: alpha, creatorId: owner.user.id, identifier: 'ALP-1', status: 'DONE', priority: 'HIGH', dueDate: daysFromNow(-1), completedAt: daysFromNow(-1) });
  const overdueAlpha = await createTask({ project: alpha, creatorId: owner.user.id, identifier: 'ALP-2', status: 'IN_PROGRESS', priority: 'MEDIUM', dueDate: daysFromNow(-1) });
  const soonAlpha = await createTask({ project: alpha, creatorId: owner.user.id, identifier: 'ALP-3', status: 'TODO', priority: 'LOW', dueDate: daysFromNow(3) });
  await createTask({ project: beta, creatorId: owner.user.id, identifier: 'BET-1', status: 'DONE', priority: 'HIGH', completedAt: daysFromNow(-2) });
  await createTask({ project: beta, creatorId: owner.user.id, identifier: 'BET-2', status: 'BACKLOG', priority: 'NONE' });
  await createTask({ project: alpha, creatorId: owner.user.id, identifier: 'ALP-4', status: 'TODO', dueDate: daysFromNow(-5), archived: true });

  return { owner, workspace, alpha, beta, empty, doneAlpha, overdueAlpha, soonAlpha };
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: known() } } } });
  await prisma.user.deleteMany({ where: { email: { in: known() } } });
  await prisma.$disconnect();
});

describe('GET /reports/overview', () => {
  it('returns workspace metrics, distributions and lists', async () => {
    const { owner, workspace, doneAlpha, overdueAlpha, soonAlpha } = await seed();
    const res = await owner.agent.get(`/api/v1/reports/overview?workspaceId=${workspace.id}`);

    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({
      total: 5,
      completed: 2,
      inProgress: 1,
      overdue: 1,
      dueSoon: 1,
      dueToday: 0,
      completionRate: 40,
    });
    expect(res.body.byStatus).toMatchObject({ BACKLOG: 1, TODO: 1, IN_PROGRESS: 1, IN_REVIEW: 0, DONE: 2 });
    expect(res.body.byPriority).toMatchObject({ URGENT: 0, HIGH: 2, MEDIUM: 1, LOW: 1, NONE: 1 });
    expect(res.body.completionTrend).toHaveLength(30);
    expect(res.body.completionTrend.reduce((sum, day) => sum + day.count, 0)).toBe(2);
    expect(res.body.lists.overdue.map((task) => task.identifier)).toEqual([overdueAlpha.identifier]);
    expect(res.body.lists.upcoming.map((task) => task.identifier)).toContain(soonAlpha.identifier);
    expect(res.body.lists.recentlyCompleted.map((task) => task.identifier)).toContain(doneAlpha.identifier);
    expect(res.body.counts).toMatchObject({ overdue: 1, recentlyCompleted: 2 });
    expect(res.body.projectProgress.find((project) => project.key === 'ALP')).toMatchObject({ total: 3, completed: 1, overdue: 1, completionRate: 33 });
    expect(res.body.projectProgress.find((project) => project.key === 'EMP')).toMatchObject({ total: 0, completed: 0, completionRate: null });
    expect(res.body.attention.map((project) => project.key)).toContain('ALP');
  });

  it('applies status, priority and project filters consistently', async () => {
    const { owner, workspace, alpha, empty } = await seed();
    const base = `/api/v1/reports/overview?workspaceId=${workspace.id}`;

    const done = await owner.agent.get(`${base}&status=DONE`);
    expect(done.status).toBe(200);
    expect(done.body.summary).toMatchObject({ total: 2, completed: 2, inProgress: 0, overdue: 0, dueSoon: 0, completionRate: 100 });
    expect(done.body.lists.overdue).toEqual([]);
    expect(done.body.lists.recentlyCompleted).toHaveLength(2);

    const todo = await owner.agent.get(`${base}&status=TODO`);
    expect(todo.status).toBe(200);
    expect(todo.body.summary).toMatchObject({ total: 1, completed: 0, completionRate: 0 });
    expect(todo.body.attention).toEqual([]);

    const high = await owner.agent.get(`${base}&priority=HIGH`);
    expect(high.status).toBe(200);
    expect(high.body.summary.total).toBe(2);

    const project = await owner.agent.get(`${base}&projectId=${alpha.id}`);
    expect(project.status).toBe(200);
    expect(project.body.summary).toMatchObject({ total: 3, completed: 1, overdue: 1, completionRate: 33 });
    expect(project.body.projectProgress).toHaveLength(1);

    const noTasks = await owner.agent.get(`${base}&projectId=${empty.id}&days=7`);
    expect(noTasks.status).toBe(200);
    expect(noTasks.body.summary).toMatchObject({ total: 0, completed: 0, completionRate: null });
    expect(noTasks.body.completionTrend).toHaveLength(7);
    expect(noTasks.body.lists).toEqual({ overdue: [], upcoming: [], recentlyCompleted: [] });
  });

  it('rejects invalid filters and cross-workspace projects', async () => {
    const { owner, workspace } = await seed();
    const other = await createWorkspace(owner.agent, 'Other WS');
    const otherProject = await createProject(owner.agent, other.id, 'OTH');

    const badDays = await owner.agent.get(`/api/v1/reports/overview?workspaceId=${workspace.id}&days=6`);
    expect(badDays.status).toBe(400);

    const badStatus = await owner.agent.get(`/api/v1/reports/overview?workspaceId=${workspace.id}&status=NOPE`);
    expect(badStatus.status).toBe(400);

    const crossProject = await owner.agent.get(`/api/v1/reports/overview?workspaceId=${workspace.id}&projectId=${otherProject.id}`);
    expect(crossProject.status).toBe(404);

    const outsider = await register('Outsider');
    const nonMember = await outsider.agent.get(`/api/v1/reports/overview?workspaceId=${workspace.id}`);
    expect(nonMember.status).toBe(404);
  });
});
