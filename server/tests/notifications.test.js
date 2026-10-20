import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];

async function register(name = 'User') {
  const email = `notify_${rnd()}@test.dev`;
  emails.push(email);
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ name, email, password: pw });
  expect(res.status).toBe(201);
  return { agent, user: res.body.user, email };
}

async function createWorkspace(agent, name = 'Notifications WS') {
  const res = await agent.post('/api/v1/workspaces').send({ name });
  expect(res.status).toBe(201);
  return res.body.workspace;
}

async function createProject(agent, workspaceId, key) {
  const res = await agent.post(`/api/v1/workspaces/${workspaceId}/projects`).send({
    name: `Project ${key}`,
    key,
  });
  expect(res.status).toBe(201);
  return res.body.project;
}

async function addMember(workspaceId, userId, role = 'MEMBER') {
  await prisma.workspaceMembership.create({ data: { workspaceId, userId, role } });
}

async function createTask(agent, projectId, body) {
  const res = await agent.post(`/api/v1/projects/${projectId}/tasks`).send(body);
  expect(res.status).toBe(201);
  return res.body.task;
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe('task watchers', () => {
  it('auto-watches creators and assignees and exposes only the caller state', async () => {
    const owner = await register('Watch Owner');
    const member = await register('Watch Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'WCH');
    await addMember(ws.id, member.user.id);

    const assigned = await createTask(owner.agent, project.id, {
      title: 'Assigned task',
      assigneeId: member.user.id,
    });

    const stored = await prisma.taskWatcher.findMany({
      where: { taskId: assigned.id },
      select: { userId: true },
    });
    expect(stored.map((row) => row.userId).sort()).toEqual([owner.user.id, member.user.id].sort());

    const ownerView = await owner.agent.get(`/api/v1/tasks/${assigned.id}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.task.watching.map((row) => row.userId)).toEqual([owner.user.id]);

    const memberView = await member.agent.get(`/api/v1/tasks/${assigned.id}`);
    expect(memberView.body.task.watching.map((row) => row.userId)).toEqual([member.user.id]);

    const ownNotifications = await member.agent.get('/api/v1/notifications');
    expect(ownNotifications.status).toBe(200);
    expect(ownNotifications.body.notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'task.assigned', taskId: assigned.id }),
      ])
    );

    const ownerNotifications = await owner.agent.get('/api/v1/notifications');
    expect(ownerNotifications.body.notifications.some((n) => n.taskId === assigned.id)).toBe(false);
  });

  it('toggles watch state idempotently and rejects foreign workspace tasks', async () => {
    const owner = await register('Toggle Owner');
    const member = await register('Toggle Member');
    const outsider = await register('Toggle Outsider');
    const ws = await createWorkspace(owner.agent);
    const foreignWs = await createWorkspace(outsider.agent, 'Foreign WS');
    const project = await createProject(owner.agent, ws.id, 'TGL');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Watch toggle' });

    const initial = await member.agent.get(`/api/v1/tasks/${task.id}`);
    expect(initial.body.task.watching).toEqual([]);

    expect((await member.agent.post(`/api/v1/tasks/${task.id}/watch`)).body).toEqual({ watching: true });
    expect((await member.agent.post(`/api/v1/tasks/${task.id}/watch`)).body).toEqual({ watching: true });
    expect((await member.agent.get(`/api/v1/tasks/${task.id}`)).body.task.watching).toHaveLength(1);
    expect((await member.agent.delete(`/api/v1/tasks/${task.id}/watch`)).body).toEqual({ watching: false });
    expect((await member.agent.get(`/api/v1/tasks/${task.id}`)).body.task.watching).toEqual([]);

    const foreignGet = await outsider.agent.get(`/api/v1/tasks/${task.id}`);
    expect(foreignGet.status).toBe(404);
    const foreignWatch = await outsider.agent.post(`/api/v1/tasks/${task.id}/watch`);
    expect(foreignWatch.status).toBe(404);

    const watchers = await outsider.agent.get(`/api/v1/tasks/${task.id}/watchers`);
    expect(watchers.status).toBe(404);
    expect(foreignWs.id).not.toBe(ws.id);
  });

  it('auto-watches a newly assigned member and notifies once', async () => {
    const owner = await register('Assign Owner');
    const member = await register('Assign Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'ASN');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Reassign me' });

    const assigned = await owner.agent.patch(`/api/v1/tasks/${task.id}`).send({ assigneeId: member.user.id });
    expect(assigned.status).toBe(200);

    const watcher = await prisma.taskWatcher.findUnique({
      where: { taskId_userId: { taskId: task.id, userId: member.user.id } },
    });
    expect(watcher).not.toBeNull();

    const notifications = await prisma.notification.findMany({
      where: { userId: member.user.id, taskId: task.id, type: 'task.assigned' },
    });
    expect(notifications).toHaveLength(1);

    await owner.agent.patch(`/api/v1/tasks/${task.id}`).send({ priority: 'HIGH' });
    const unchanged = await prisma.notification.count({
      where: { userId: member.user.id, taskId: task.id, type: 'task.assigned' },
    });
    expect(unchanged).toBe(1);
  });

  it('notifies bulk-assigned members and respects their preference', async () => {
    const owner = await register('Bulk Notify Owner');
    const member = await register('Bulk Notify Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'BNT');
    await addMember(ws.id, member.user.id);
    const first = await createTask(owner.agent, project.id, { title: 'Bulk first' });
    const second = await createTask(owner.agent, project.id, { title: 'Bulk second' });

    await member.agent.patch('/api/v1/notifications/preferences').send({
      preferences: { 'task.assigned': false },
    });

    const bulk = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [first.id, second.id],
      assigneeId: member.user.id,
    });
    expect(bulk.status).toBe(200);

    const watchers = await prisma.taskWatcher.count({
      where: { userId: member.user.id, taskId: { in: [first.id, second.id] } },
    });
    expect(watchers).toBe(2);
    const delivered = await prisma.notification.count({
      where: { userId: member.user.id, taskId: { in: [first.id, second.id] } },
    });
    expect(delivered).toBe(0);
  });
});

describe('comment mentions and watcher notifications', () => {
  it('delivers a mention instead of a duplicate watcher notification', async () => {
    const owner = await register('Comment Owner');
    const member = await register('Comment Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'CMT');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Discuss this' });
    await member.agent.post(`/api/v1/tasks/${task.id}/watch`);

    const res = await owner.agent
      .post(`/api/v1/tasks/${task.id}/comments`)
      .send({ body: `Hi @[CEO](${member.user.id}), please review.` });
    expect(res.status).toBe(201);
    expect(res.body.comment.body).toBe(`Hi @[${member.user.name}](${member.user.id}), please review.`);

    const notifications = await prisma.notification.findMany({
      where: { userId: member.user.id, taskId: task.id },
    });
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      type: 'comment.mention',
      body: `Hi @${member.user.name}, please review.`,
    });

    const authorNotifications = await prisma.notification.count({
      where: { userId: owner.user.id, taskId: task.id },
    });
    expect(authorNotifications).toBe(0);
  });

  it('notifies watchers of plain comments, auto-watches commenters and respects prefs', async () => {
    const owner = await register('Watcher Owner');
    const member = await register('Watcher Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'WTR');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Watcher task' });
    await member.agent.post(`/api/v1/tasks/${task.id}/watch`);

    const first = await owner.agent
      .post(`/api/v1/tasks/${task.id}/comments`)
      .send({ body: 'A normal update without mentions.' });
    expect(first.status).toBe(201);

    const created = await prisma.notification.findMany({
      where: { userId: member.user.id, taskId: task.id, type: 'comment.created' },
    });
    expect(created).toHaveLength(1);

    const memberComment = await member.agent
      .post(`/api/v1/tasks/${task.id}/comments`)
      .send({ body: 'I am now following this thread.' });
    expect(memberComment.status).toBe(201);
    const memberWatcher = await prisma.taskWatcher.findUnique({
      where: { taskId_userId: { taskId: task.id, userId: member.user.id } },
    });
    expect(memberWatcher).not.toBeNull();
    expect(await prisma.notification.count({
      where: { userId: member.user.id, taskId: task.id, type: 'comment.created' },
    })).toBe(1);

    await member.agent.patch('/api/v1/notifications/preferences').send({
      preferences: { 'comment.created': false },
    });
    await owner.agent
      .post(`/api/v1/tasks/${task.id}/comments`)
      .send({ body: 'This update should be suppressed.' });
    expect(await prisma.notification.count({
      where: { userId: member.user.id, taskId: task.id, type: 'comment.created' },
    })).toBe(1);
  });

  it('stops watcher delivery and clears watcher rows when a member is removed', async () => {
    const owner = await register('Removal Owner');
    const member = await register('Removal Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'RMV');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Remove watcher' });
    await member.agent.post(`/api/v1/tasks/${task.id}/watch`);

    await owner.agent.post(`/api/v1/tasks/${task.id}/comments`).send({ body: 'Before removal' });
    expect(await prisma.notification.count({
      where: { userId: member.user.id, taskId: task.id, type: 'comment.created' },
    })).toBe(1);

    const removed = await owner.agent.delete(`/api/v1/workspaces/${ws.id}/members/${member.user.id}`);
    expect(removed.status).toBe(204);
    expect(await prisma.taskWatcher.count({
      where: { userId: member.user.id, taskId: task.id },
    })).toBe(0);

    await owner.agent.post(`/api/v1/tasks/${task.id}/comments`).send({ body: 'After removal' });
    expect(await prisma.notification.count({
      where: { userId: member.user.id, taskId: task.id, type: 'comment.created' },
    })).toBe(1);
  });

  it('ignores forged mention ids for users outside the task workspace', async () => {
    const owner = await register('Mention Owner');
    const outsider = await register('Mention Outsider');
    await createWorkspace(outsider.agent, 'Outsider Mention WS');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'MFG');
    const task = await createTask(owner.agent, project.id, { title: 'Forged mention' });

    const res = await owner.agent
      .post(`/api/v1/tasks/${task.id}/comments`)
      .send({ body: `Do not notify @[Outsider](${outsider.user.id})` });
    expect(res.status).toBe(201);

    expect(await prisma.notification.count({
      where: { userId: outsider.user.id, taskId: task.id },
    })).toBe(0);
    const comments = await prisma.taskComment.findMany({ where: { taskId: task.id } });
    expect(comments[0].body).toBe('Do not notify @Outsider');
  });
});

describe('notification isolation and workspace events', () => {
  it('scopes reads to the owner and returns 404 for another user', async () => {
    const owner = await register('Read Owner');
    const member = await register('Read Member');
    const ws = await createWorkspace(owner.agent);
    const project = await createProject(owner.agent, ws.id, 'RED');
    await addMember(ws.id, member.user.id);
    const task = await createTask(owner.agent, project.id, { title: 'Read scope', assigneeId: member.user.id });

    const notification = await prisma.notification.findFirst({
      where: { userId: member.user.id, taskId: task.id },
    });
    expect(notification).not.toBeNull();

    const hijack = await owner.agent.patch(`/api/v1/notifications/${notification.id}/read`);
    expect(hijack.status).toBe(404);

    const own = await member.agent.patch(`/api/v1/notifications/${notification.id}/read`);
    expect(own.status).toBe(200);
    expect(own.body.notification.readAt).not.toBeNull();

    const list = await member.agent.get('/api/v1/notifications');
    expect(list.body.notifications.every((item) => item.userId === member.user.id)).toBe(true);

    const readAll = await member.agent.post('/api/v1/notifications/read-all');
    expect(readAll.status).toBe(204);
    const unread = await prisma.notification.count({ where: { userId: member.user.id, readAt: null } });
    expect(unread).toBe(0);
  });

  it('notifies role changes and invitations, honouring their preferences', async () => {
    const owner = await register('Workspace Owner');
    const member = await register('Workspace Member');
    const invitee = await register('Workspace Invitee');
    const ws = await createWorkspace(owner.agent, 'Notify Workspace');
    await addMember(ws.id, member.user.id);

    const role = await owner.agent.patch(`/api/v1/workspaces/${ws.id}/members/${member.user.id}`).send({ role: 'ADMIN' });
    expect(role.status).toBe(200);
    expect(await prisma.notification.count({
      where: { userId: member.user.id, type: 'member.role_changed' },
    })).toBe(1);

    await invitee.agent.patch('/api/v1/notifications/preferences').send({
      preferences: { 'member.invited': false },
    });
    const invited = await owner.agent.post(`/api/v1/workspaces/${ws.id}/invitations`).send({
      email: invitee.email,
      role: 'MEMBER',
    });
    expect(invited.status).toBe(201);
    expect(await prisma.notification.count({
      where: { userId: invitee.user.id, type: 'member.invited' },
    })).toBe(0);
  });
});
