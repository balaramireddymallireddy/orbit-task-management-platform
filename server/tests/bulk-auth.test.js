import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];
const known = () => emails.filter(Boolean);

async function register(name = 'User') {
  const email = `bulk_${rnd()}@test.dev`;
  emails.push(email);
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ name, email, password: pw });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user };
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

async function createTask(agent, projectId, title) {
  const res = await agent.post(`/api/v1/projects/${projectId}/tasks`).send({ title });
  expect(res.status).toBe(201);
  return res.body.task;
}

async function addMember(workspaceId, userId, role = 'MEMBER') {
  await prisma.workspaceMembership.create({ data: { workspaceId, userId, role } });
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: known() } } } });
  await prisma.user.deleteMany({ where: { email: { in: known() } } });
  await prisma.$disconnect();
});

describe('bulk update authorization across workspaces', () => {
  it('rejects a mixed-workspace bulk assign when the assignee misses one workspace and changes nothing', async () => {
    const owner = await register('Bulk Owner');
    const member = await register('Bulk Member');
    const wsA = await createWorkspace(owner.agent, 'Bulk WS A');
    const wsB = await createWorkspace(owner.agent, 'Bulk WS B');
    const projectA = await createProject(owner.agent, wsA.id, 'BA1');
    const projectB = await createProject(owner.agent, wsB.id, 'BA2');
    const taskA = await createTask(owner.agent, projectA.id, 'Task in A');
    const taskB = await createTask(owner.agent, projectB.id, 'Task in B');
    await addMember(wsA.id, member.user.id);

    const res = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [taskA.id, taskB.id],
      assigneeId: member.user.id,
    });
    expect(res.status).toBe(400);

    const stored = await prisma.task.findMany({ where: { id: { in: [taskA.id, taskB.id] } } });
    expect(stored).toHaveLength(2);
    expect(stored.every((task) => task.assigneeId === null)).toBe(true);
  });

  it('silently skips tasks the caller cannot access instead of leaking them', async () => {
    const alice = await register('Alice');
    const bob = await register('Bob');
    const wsA = await createWorkspace(alice.agent, 'Alice WS');
    const wsB = await createWorkspace(bob.agent, 'Bob WS');
    const projectA = await createProject(alice.agent, wsA.id, 'ALC');
    const projectB = await createProject(bob.agent, wsB.id, 'BOB');
    const taskA = await createTask(alice.agent, projectA.id, 'Alice task');
    const taskB = await createTask(bob.agent, projectB.id, 'Bob task');

    const res = await alice.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [taskA.id, taskB.id],
      status: 'DONE',
    });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(1);

    const storedA = await prisma.task.findUnique({ where: { id: taskA.id } });
    const storedB = await prisma.task.findUnique({ where: { id: taskB.id } });
    expect(storedA.status).toBe('DONE');
    expect(storedB.status).not.toBe('DONE');
  });

  it('gives a guest no write access through bulk update', async () => {
    const owner = await register('Guest Owner');
    const guest = await register('Guest User');
    const ws = await createWorkspace(owner.agent, 'Guest WS');
    const project = await createProject(owner.agent, ws.id, 'GST');
    const task = await createTask(owner.agent, project.id, 'Guest task');
    await addMember(ws.id, guest.user.id, 'GUEST');

    const res = await guest.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [task.id],
      status: 'DONE',
    });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(0);

    const stored = await prisma.task.findUnique({ where: { id: task.id } });
    expect(stored.status).not.toBe('DONE');
  });
});
