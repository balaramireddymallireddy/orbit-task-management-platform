import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const emailA = `alice_${rnd()}@test.dev`;
const emailB = `bob_${rnd()}@test.dev`;
const emailC = `carol_${rnd()}@test.dev`;

let agentA, agentB, agentC;
let workspaceA, projectA, taskA;

beforeAll(async () => {
  agentA = request.agent(app);
  agentB = request.agent(app);
  agentC = request.agent(app);
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: [emailA, emailB, emailC] } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.workspace.deleteMany({ where: { ownerId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe('authentication', () => {
  it('registers a new user', async () => {
    const res = await agentA.post('/api/v1/auth/register').send({ name: 'Alice', email: emailA, password: 'password123' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(emailA);
    expect(res.body.user.password).toBeUndefined();
  });

  it('rejects duplicate email', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'Alice2', email: emailA, password: 'password123' });
    expect(res.status).toBe(409);
  });

  it('rejects short passwords', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ name: 'X', email: `x_${rnd()}@test.dev`, password: 'short' });
    expect(res.status).toBe(400);
  });

  it('returns the current user when authenticated', async () => {
    const res = await agentA.get('/api/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(emailA);
  });

  it('blocks unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/v1/workspaces');
    expect(res.status).toBe(401);
  });

  it('logs in with correct credentials and rejects wrong ones', async () => {
    await agentB.post('/api/v1/auth/register').send({ name: 'Bob', email: emailB, password: 'password123' });
    const bad = await request(app).post('/api/v1/auth/login').send({ email: emailA, password: 'wrong' });
    expect(bad.status).toBe(401);
    const good = await request(app).post('/api/v1/auth/login').send({ email: emailA, password: 'password123' });
    expect(good.status).toBe(200);
  });
});

describe('workspaces, projects and tasks', () => {
  it('creates a workspace', async () => {
    const res = await agentA.post('/api/v1/workspaces').send({ name: 'Acme' });
    expect(res.status).toBe(201);
    workspaceA = res.body.workspace;
    expect(workspaceA.role).toBe('OWNER');
  });

  it('creates a project', async () => {
    const res = await agentA.post(`/api/v1/workspaces/${workspaceA.id}/projects`).send({ name: 'Web', key: 'WEB' });
    expect(res.status).toBe(201);
    projectA = res.body.project;
  });

  it('rejects duplicate project key', async () => {
    const res = await agentA.post(`/api/v1/workspaces/${workspaceA.id}/projects`).send({ name: 'Web2', key: 'WEB' });
    expect(res.status).toBe(409);
  });

  it('creates tasks with sequential identifiers', async () => {
    const r1 = await agentA.post(`/api/v1/projects/${projectA.id}/tasks`).send({ title: 'First' });
    const r2 = await agentA.post(`/api/v1/projects/${projectA.id}/tasks`).send({ title: 'Second' });
    expect(r1.status).toBe(201);
    expect(r1.body.task.identifier).toBe('WEB-1');
    expect(r2.body.task.identifier).toBe('WEB-2');
    taskA = r1.body.task;
  });

  it('rejects blank task titles', async () => {
    const res = await agentA.post(`/api/v1/projects/${projectA.id}/tasks`).send({ title: '  ' });
    expect(res.status).toBe(400);
  });

  it('moves a task between statuses', async () => {
    const res = await agentA.patch(`/api/v1/tasks/${taskA.id}`).send({ status: 'IN_PROGRESS' });
    expect(res.status).toBe(200);
    expect(res.body.task.status).toBe('IN_PROGRESS');
  });

  it('lists tasks for the project', async () => {
    const res = await agentA.get(`/api/v1/projects/${projectA.id}/tasks`);
    expect(res.status).toBe(200);
    expect(res.body.tasks.length).toBe(2);
  });

  it('adds and rejects a cyclic dependency', async () => {
    const tasks = (await agentA.get(`/api/v1/projects/${projectA.id}/tasks`)).body.tasks;
    const [t1, t2] = tasks;
    const ok = await agentA.post(`/api/v1/tasks/${t1.id}/dependencies`).send({ blockingId: t2.id, type: 'BLOCKS' });
    expect(ok.status).toBe(201);
    const cycle = await agentA.post(`/api/v1/tasks/${t2.id}/dependencies`).send({ blockingId: t1.id, type: 'BLOCKS' });
    expect(cycle.status).toBe(400);
  });

  it('creates subtasks', async () => {
    const res = await agentA.post(`/api/v1/tasks/${taskA.id}/subtasks`).send({ title: 'Child' });
    expect(res.status).toBe(201);
    expect(res.body.task.parentId).toBe(taskA.id);
  });

  it('adds comments and records activity', async () => {
    const c = await agentA.post(`/api/v1/tasks/${taskA.id}/comments`).send({ body: 'Looks good' });
    expect(c.status).toBe(201);
    const activity = await agentA.get(`/api/v1/tasks/${taskA.id}/activity`);
    expect(activity.body.events.length).toBeGreaterThan(0);
  });

  it('computes dashboard metrics from real data', async () => {
    const res = await agentA.get(`/api/v1/reports/dashboard?workspaceId=${workspaceA.id}`);
    expect(res.status).toBe(200);
    expect(res.body.summary.total).toBeGreaterThanOrEqual(3);
  });
});

describe('authorization and workspace isolation', () => {
  it('prevents a non-member from reading another workspace project', async () => {
    const res = await agentB.get(`/api/v1/projects/${projectA.id}`);
    expect([403, 404]).toContain(res.status);
  });

  it('prevents a non-member from creating tasks in another workspace', async () => {
    const res = await agentB.post(`/api/v1/projects/${projectA.id}/tasks`).send({ title: 'Intrusion' });
    expect([403, 404]).toContain(res.status);
  });

  it('hides other workspaces from the workspace list', async () => {
    const res = await agentB.get('/api/v1/workspaces');
    expect(res.body.workspaces.some((w) => w.id === workspaceA.id)).toBe(false);
  });

  it('supports inviting and accepting a member', async () => {
    const inv = await agentA.post(`/api/v1/workspaces/${workspaceA.id}/invitations`).send({ email: emailC, role: 'MEMBER' });
    expect(inv.status).toBe(201);
    await agentC.post('/api/v1/auth/register').send({ name: 'Carol', email: emailC, password: 'password123' });
    const pre = await agentC.get(`/api/v1/invitations/${inv.body.invitation.token}`);
    expect(pre.status).toBe(200);
    const accept = await agentC.post(`/api/v1/invitations/${inv.body.invitation.token}/accept`);
    expect(accept.status).toBe(201);
    const access = await agentC.get(`/api/v1/projects/${projectA.id}`);
    expect(access.status).toBe(200);
  });

  it('denies guests from modifying tasks', async () => {
    const inv = await agentA.post(`/api/v1/workspaces/${workspaceA.id}/invitations`).send({ email: `guest_${rnd()}@test.dev`, role: 'GUEST' });
    const guestEmail = inv.body.invitation.email;
    const guest = request.agent(app);
    await guest.post('/api/v1/auth/register').send({ name: 'Guest', email: guestEmail, password: 'password123' });
    await guest.post(`/api/v1/invitations/${inv.body.invitation.token}/accept`);
    const res = await guest.patch(`/api/v1/tasks/${taskA.id}`).send({ title: 'Hacked' });
    expect(res.status).toBe(403);
    await prisma.user.deleteMany({ where: { email: guestEmail } });
  });
});
