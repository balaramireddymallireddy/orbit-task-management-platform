import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { updateTask } from '../src/modules/tasks/task.service.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];
const known = () => emails.filter(Boolean);

async function register(name = 'User') {
  const email = `gap_${rnd()}@test.dev`;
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

async function addMember(workspaceId, userId, role = 'MEMBER') {
  await prisma.workspaceMembership.create({ data: { workspaceId, userId, role } });
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: known() } } } });
  await prisma.user.deleteMany({ where: { email: { in: known() } } });
  await prisma.$disconnect();
});

describe('invitation revocation is tenant-scoped', () => {
  it('refuses to revoke an invitation that belongs to another workspace', async () => {
    const a = await register('Admin A');
    const b = await register('Admin B');
    const wsA = await createWorkspace(a.agent, 'Tenant A');
    const wsB = await createWorkspace(b.agent, 'Tenant B');

    const invitation = await prisma.workspaceInvitation.create({
      data: {
        workspaceId: wsB.id,
        email: `target_${rnd()}@test.dev`,
        role: 'MEMBER',
        token: crypto.randomBytes(24).toString('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
        inviterId: b.user.id,
      },
    });

    const res = await a.agent.delete(`/api/v1/workspaces/${wsA.id}/invitations/${invitation.id}`);
    expect(res.status).toBe(404);

    const stored = await prisma.workspaceInvitation.findUnique({ where: { id: invitation.id } });
    expect(stored.revokedAt).toBeNull();
  });

  it('revokes an invitation in the caller workspace', async () => {
    const a = await register('Admin A');
    const ws = await createWorkspace(a.agent, 'Own Tenant');
    const invitation = await prisma.workspaceInvitation.create({
      data: {
        workspaceId: ws.id,
        email: `target_${rnd()}@test.dev`,
        role: 'MEMBER',
        token: crypto.randomBytes(24).toString('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
        inviterId: a.user.id,
      },
    });

    const res = await a.agent.delete(`/api/v1/workspaces/${ws.id}/invitations/${invitation.id}`);
    expect(res.status).toBe(204);

    const stored = await prisma.workspaceInvitation.findUnique({ where: { id: invitation.id } });
    expect(stored.revokedAt).toBeInstanceOf(Date);
  });
});

describe('project lifecycle fields require admin', () => {
  it('lets a member edit descriptive fields but not status or lead', async () => {
    const owner = await register('Owner');
    const member = await register('Member');
    const outsider = await register('Outsider');
    const ws = await createWorkspace(owner.agent, 'Projects WS');
    const project = await createProject(owner.agent, ws.id, 'PRJ');
    await addMember(ws.id, member.user.id);

    const rename = await member.agent.patch(`/api/v1/projects/${project.id}`).send({ name: 'Renamed' });
    expect(rename.status).toBe(200);
    expect(rename.body.project.name).toBe('Renamed');

    const status = await member.agent.patch(`/api/v1/projects/${project.id}`).send({ status: 'COMPLETED' });
    expect(status.status).toBe(403);

    const foreignLead = await owner.agent.patch(`/api/v1/projects/${project.id}`).send({ leadId: outsider.user.id });
    expect(foreignLead.status).toBe(400);

    const validLead = await owner.agent.patch(`/api/v1/projects/${project.id}`).send({ leadId: member.user.id });
    expect(validLead.status).toBe(200);
    expect(validLead.body.project.leadId).toBe(member.user.id);
  });

  it('rejects a foreign project lead at creation', async () => {
    const owner = await register('Owner');
    const outsider = await register('Outsider');
    const ws = await createWorkspace(owner.agent, 'Create WS');

    const res = await owner.agent.post(`/api/v1/workspaces/${ws.id}/projects`).send({
      name: 'Bad Lead', key: 'BAD', leadId: outsider.user.id,
    });
    expect(res.status).toBe(400);
  });
});

describe('optimistic concurrency', () => {
  it('rejects a stale version even when another update lands after the task was read', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Concurrency WS');
    const project = await createProject(owner.agent, ws.id, 'CON');
    const created = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Concurrent task' });
    const taskId = created.body.task.id;
    const snapshot = await prisma.task.findUnique({
      where: { id: taskId },
      include: { project: { include: { workspace: true } } },
    });

    await prisma.task.update({ where: { id: taskId }, data: { version: { increment: 1 } } });

    await expect(updateTask({
      task: snapshot,
      userId: owner.user.id,
      data: { title: 'Stale overwrite', version: snapshot.version },
    })).rejects.toMatchObject({ status: 409, code: 'VERSION_CONFLICT' });

    const stored = await prisma.task.findUnique({ where: { id: taskId } });
    expect(stored.title).toBe('Concurrent task');
    expect(stored.version).toBe(snapshot.version + 1);
  });
});

describe('archived workspaces are inaccessible', () => {
  it('hides their projects and tasks from direct routes after archiving', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Archive WS');
    const project = await createProject(owner.agent, ws.id, 'ARC');
    const task = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Archived task' });

    const archived = await owner.agent.post(`/api/v1/workspaces/${ws.id}/archive`);
    expect(archived.status).toBe(204);

    expect((await owner.agent.get(`/api/v1/projects/${project.id}`)).status).toBe(404);
    expect((await owner.agent.get(`/api/v1/tasks/${task.body.task.id}`)).status).toBe(404);
    expect((await owner.agent.patch(`/api/v1/tasks/${task.body.task.id}`).send({ title: 'Nope' })).status).toBe(404);
    expect((await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Nope' })).status).toBe(404);
    expect((await owner.agent.post(`/api/v1/workspaces/${ws.id}/projects`).send({ name: 'Nope', key: 'NPE' })).status).toBe(404);
    expect((await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}`)).status).toBe(404);
  });
});

describe('bulk assignment is validated per workspace', () => {
  it('rejects an assignee who is not a member of the task workspace', async () => {
    const owner = await register('Owner');
    const outsider = await register('Outsider');
    const ws = await createWorkspace(owner.agent, 'Bulk WS');
    const project = await createProject(owner.agent, ws.id, 'BLK');
    const task = (await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Task one' })).body.task;

    const bad = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [task.id], assigneeId: outsider.user.id,
    });
    expect(bad.status).toBe(400);

    const empty = await owner.agent.patch('/api/v1/tasks/bulk/update').send({ ids: [task.id] });
    expect(empty.status).toBe(400);

    const good = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [task.id], assigneeId: owner.user.id,
    });
    expect(good.status).toBe(200);
    expect(good.body.updated).toBe(1);
  });
});

describe('workspace CSV export', () => {
  it('returns workspace tasks as CSV and neutralises formulas', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Export WS');
    const project = await createProject(owner.agent, ws.id, 'EXP');
    const formulas = ['=SUM(1,1)', '  =SUM(2,2)', '+cmd', '-cmd', '@cmd'];
    for (const title of formulas) {
      const created = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title });
      expect(created.status).toBe(201);
    }

    const res = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&status=BACKLOG&priority=NONE`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    for (const title of formulas) {
      expect(res.text).toContain(`'${title.trim()}`);
    }
  });

  it('rejects an unsupported status with a safe validation error', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Bad Status WS');

    const res = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&status=CANCELLED`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'Validation failed' });
    expect(res.body.error.details).toContainEqual({ path: 'status', message: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toMatch(/PrismaClient|unhandled|stack/i);
  });

  it('rejects an unsupported priority with a safe validation error', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Bad Priority WS');

    const res = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&priority=CRITICAL`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', message: 'Validation failed' });
    expect(res.body.error.details).toContainEqual({ path: 'priority', message: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toMatch(/PrismaClient|unhandled|stack/i);
  });

  it('validates the workspace and project identifiers', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Identifiers WS');
    const otherWs = await createWorkspace(owner.agent, 'Other Identifiers WS');
    const otherProject = await createProject(owner.agent, otherWs.id, 'OTH');

    const missing = await owner.agent.get('/api/v1/reports/export');
    expect(missing.status).toBe(400);
    expect(missing.body.error.details).toContainEqual({ path: 'workspaceId', message: expect.any(String) });

    const malformed = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&projectId=not-a-uuid`);
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.details).toContainEqual({ path: 'projectId', message: expect.any(String) });

    const malformedWorkspace = await owner.agent.get('/api/v1/reports/export?workspaceId=not-a-uuid');
    expect(malformedWorkspace.status).toBe(400);
    expect(malformedWorkspace.body.error.details).toContainEqual({ path: 'workspaceId', message: expect.any(String) });

    const crossProject = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&projectId=${otherProject.id}`);
    expect(crossProject.status).toBe(404);
  });

  it('exports only rows matching valid status and priority filters', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Filtered Export WS');
    const project = await createProject(owner.agent, ws.id, 'FLT');
    const createExportTask = async (title, status, priority) => {
      const res = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title, status, priority });
      expect(res.status).toBe(201);
      return res.body.task;
    };
    const doneHigh = await createExportTask('Done high', 'DONE', 'HIGH');
    const doneLow = await createExportTask('Done low', 'DONE', 'LOW');
    const todoHigh = await createExportTask('Todo high', 'TODO', 'HIGH');

    const res = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&status=DONE&priority=HIGH`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="orbit-tasks-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.text).toContain(doneHigh.identifier);
    expect(res.text).not.toContain(doneLow.identifier);
    expect(res.text).not.toContain(todoHigh.identifier);
    expect(res.text.replace(/^\uFEFF/, '').trim().split('\r\n')).toHaveLength(2);
  });

  it('returns a header-only CSV for valid filters with no matches', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Empty Export WS');

    const res = await owner.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}&status=IN_REVIEW`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const lines = res.text.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('identifier');
  });

  it('requires authentication', async () => {
    const owner = await register('Owner');
    const ws = await createWorkspace(owner.agent, 'Auth Export WS');

    const res = await request(app).get(`/api/v1/reports/export?workspaceId=${ws.id}`);
    expect(res.status).toBe(401);
  });

  it('does not export another workspace to a non-member', async () => {
    const owner = await register('Owner');
    const outsider = await register('Outsider');
    const ws = await createWorkspace(owner.agent, 'Private WS');

    const res = await outsider.agent.get(`/api/v1/reports/export?workspaceId=${ws.id}`);
    expect(res.status).toBe(404);
  });
});
