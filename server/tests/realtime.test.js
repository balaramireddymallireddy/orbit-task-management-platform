import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../src/app.js';
import { initSocket } from '../src/lib/socket.js';
import { invalidateUserSessions } from '../src/lib/sessions.js';
import { prisma } from '../src/lib/prisma.js';

process.env.SOCKET_SESSION_CHECK_MS = '1000';

const rnd = () => Math.random().toString(36).slice(2, 10);
const password = 'password123';
const emails = [];
const sockets = new Set();
let owner;
let member;
let outsider;
let workspace;
let outsiderWorkspace;
let project;
let server;
let testIo;
let baseUrl;

async function register(name) {
  const email = `realtime_${rnd()}@test.dev`;
  emails.push(email);
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ name, email, password });
  expect(res.status).toBe(201);
  return {
    agent,
    user: res.body.user,
    cookie: res.headers['set-cookie'].map((value) => value.split(';')[0]).join('; '),
  };
}

function socketClient(cookie, { origin, auth } = {}) {
  const extraHeaders = {};
  if (cookie) extraHeaders.Cookie = cookie;
  if (origin) extraHeaders.Origin = origin;
  const socket = ioClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    extraHeaders,
    auth,
  });
  sockets.add(socket);
  return socket;
}

function waitForConnect(socket, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket connect timeout')), timeout);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function waitForConnectFailure(socket, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket did not reject the connection')), timeout);
    socket.once('connect', () => {
      clearTimeout(timer);
      reject(new Error('socket unexpectedly connected'));
    });
    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      resolve(error);
    });
  });
}

function subscribe(socket, workspaceId) {
  return new Promise((resolve) => socket.emit('workspace:subscribe', workspaceId, resolve));
}

function waitForEvent(socket, eventName, predicate = () => true, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`timed out waiting for ${eventName}`));
    }, timeout);
    const handler = (payload) => {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(eventName, handler);
      resolve(payload);
    };
    socket.on(eventName, handler);
  });
}

function waitForDisconnect(socket, timeout = 5_000) {
  if (!socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('socket disconnect timeout')), timeout);
    socket.once('disconnect', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntil(check, timeout = 4_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) return;
    await delay(50);
  }
  throw new Error('condition was not met before timeout');
}

beforeAll(async () => {
  owner = await register('Realtime Owner');
  member = await register('Realtime Member');
  outsider = await register('Realtime Outsider');

  workspace = (await owner.agent.post('/api/v1/workspaces').send({ name: 'Realtime WS' })).body.workspace;
  project = (await owner.agent.post(`/api/v1/workspaces/${workspace.id}/projects`).send({ name: 'Realtime Project', key: 'RTM' })).body.project;
  outsiderWorkspace = (await outsider.agent.post('/api/v1/workspaces').send({ name: 'Outsider WS' })).body.workspace;
  await prisma.workspaceMembership.create({
    data: { workspaceId: workspace.id, userId: member.user.id, role: 'MEMBER' },
  });

  server = http.createServer(app);
  testIo = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(() => {
  for (const socket of sockets) socket.disconnect();
  sockets.clear();
});

afterAll(async () => {
  await new Promise((resolve) => testIo.close(resolve));
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: emails } } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.$disconnect();
});

describe('Socket.IO authorization', () => {
  it('rejects unauthenticated sessions and untrusted origins', async () => {
    const anonymous = socketClient();
    await expect(waitForConnectFailure(anonymous)).resolves.toBeInstanceOf(Error);
    anonymous.disconnect();

    const badCookie = socketClient('sid=bogus-session-id');
    await expect(waitForConnectFailure(badCookie)).resolves.toBeInstanceOf(Error);
    badCookie.disconnect();

    const badOrigin = socketClient(owner.cookie, { origin: 'https://evil.example' });
    await expect(waitForConnectFailure(badOrigin)).resolves.toBeInstanceOf(Error);
    badOrigin.disconnect();
  });

  it('allows only authorized workspace rooms and ignores client identity claims', async () => {
    const own = socketClient(owner.cookie, { origin: 'http://localhost:5173', auth: { userId: outsider.user.id } });
    await waitForConnect(own);
    await expect(subscribe(own, workspace.id)).resolves.toEqual({ ok: true });
    await expect(subscribe(own, outsiderWorkspace.id)).resolves.toMatchObject({ ok: false });
    own.disconnect();

    const foreign = socketClient(outsider.cookie);
    await waitForConnect(foreign);
    await expect(subscribe(foreign, workspace.id)).resolves.toMatchObject({ ok: false });
    foreign.disconnect();
  });
});

describe('task events', () => {
  it('broadcasts successful task changes only to the task workspace', async () => {
    const memberSocket = socketClient(member.cookie);
    await waitForConnect(memberSocket);
    await expect(subscribe(memberSocket, workspace.id)).resolves.toEqual({ ok: true });

    const outsiderSocket = socketClient(outsider.cookie);
    await waitForConnect(outsiderSocket);
    await expect(subscribe(outsiderSocket, outsiderWorkspace.id)).resolves.toEqual({ ok: true });

    const leaked = [];
    for (const eventName of ['task:created', 'task:updated', 'task:deleted', 'tasks:bulk_updated']) {
      outsiderSocket.on(eventName, (payload) => leaked.push(payload));
    }

    const createdPromise = waitForEvent(
      memberSocket,
      'task:created',
      (event) => event.task?.title === 'Realtime task'
    );
    const create = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({
      title: 'Realtime task',
      status: 'BACKLOG',
      priority: 'LOW',
    });
    expect(create.status).toBe(201);
    const taskId = create.body.task.id;
    const created = await createdPromise;
    expect(created).toMatchObject({
      type: 'task:created',
      workspaceId: workspace.id,
      task: {
        id: taskId,
        title: 'Realtime task',
        status: 'BACKLOG',
        priority: 'LOW',
        projectId: project.id,
        assigneeId: null,
      },
    });
    expect(created.task).not.toHaveProperty('assignee');
    expect(JSON.stringify(created)).not.toContain('@test.dev');

    const renamedPromise = waitForEvent(
      memberSocket,
      'task:updated',
      (event) => event.task?.id === taskId && event.changes?.title?.to === 'Realtime renamed'
    );
    const rename = await owner.agent.patch(`/api/v1/tasks/${taskId}`).send({ title: 'Realtime renamed' });
    expect(rename.status).toBe(200);
    expect((await renamedPromise).changes.title).toEqual({ from: 'Realtime task', to: 'Realtime renamed' });

    const statusPromise = waitForEvent(
      memberSocket,
      'task:updated',
      (event) => event.task?.id === taskId && event.changes?.status?.to === 'IN_PROGRESS'
    );
    const status = await owner.agent.patch(`/api/v1/tasks/${taskId}`).send({ status: 'IN_PROGRESS' });
    expect(status.status).toBe(200);
    expect((await statusPromise).changes.status).toEqual({ from: 'BACKLOG', to: 'IN_PROGRESS' });

    const assignmentPromise = waitForEvent(
      memberSocket,
      'task:updated',
      (event) => event.task?.id === taskId && event.changes?.assigneeId?.to === member.user.id
    );
    const assignment = await owner.agent.patch(`/api/v1/tasks/${taskId}`).send({ assigneeId: member.user.id });
    expect(assignment.status).toBe(200);
    expect((await assignmentPromise).task.assigneeId).toBe(member.user.id);

    const deletedPromise = waitForEvent(memberSocket, 'task:deleted', (event) => event.taskId === taskId);
    const deleted = await owner.agent.delete(`/api/v1/tasks/${taskId}`);
    expect(deleted.status).toBe(204);
    expect(await deletedPromise).toMatchObject({
      type: 'task:deleted',
      workspaceId: workspace.id,
      taskId,
      projectId: project.id,
    });

    await delay(300);
    expect(leaked).toEqual([]);
    memberSocket.disconnect();
    outsiderSocket.disconnect();
  });

  it('delivers notification:new only to the recipient user room', async () => {
    const recipientSocket = socketClient(member.cookie);
    await waitForConnect(recipientSocket);
    const outsiderSocket = socketClient(outsider.cookie);
    await waitForConnect(outsiderSocket);

    const leaked = [];
    outsiderSocket.on('notification:new', (payload) => leaked.push(payload));

    const deliveredPromise = waitForEvent(
      recipientSocket,
      'notification:new',
      (notification) => notification.body === 'Notify on assignment'
    );
    const created = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({
      title: 'Notify on assignment',
      assigneeId: member.user.id,
    });
    expect(created.status).toBe(201);
    const delivered = await deliveredPromise;
    expect(delivered).toMatchObject({
      type: 'task.assigned',
      userId: member.user.id,
      taskId: created.body.task.id,
    });

    await delay(250);
    expect(leaked).toEqual([]);
    recipientSocket.disconnect();
    outsiderSocket.disconnect();
  });

  it('emits no events for failed or unauthorized mutations', async () => {
    const memberSocket = socketClient(member.cookie);
    await waitForConnect(memberSocket);
    await expect(subscribe(memberSocket, workspace.id)).resolves.toEqual({ ok: true });

    const createdPromise = waitForEvent(
      memberSocket,
      'task:created',
      (event) => event.task?.title === 'Untouched task'
    );
    const create = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Untouched task' });
    expect(create.status).toBe(201);
    await createdPromise;
    const taskId = create.body.task.id;

    const cycleA = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Cycle A' });
    const cycleB = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Cycle B' });
    await prisma.taskDependency.create({
      data: { blockedId: cycleB.body.task.id, blockingId: cycleA.body.task.id, type: 'BLOCKS' },
    });

    const events = [];
    for (const eventName of ['task:created', 'task:updated', 'task:deleted', 'tasks:bulk_updated']) {
      memberSocket.on(eventName, (payload) => events.push(payload));
    }

    const invalid = await owner.agent.patch(`/api/v1/tasks/${taskId}`).send({ status: 'NOT_A_STATUS' });
    expect(invalid.status).toBe(400);
    const unauthorized = await outsider.agent.patch(`/api/v1/tasks/${taskId}`).send({ title: 'Hijacked' });
    expect(unauthorized.status).toBe(404);

    const conflict = await owner.agent.patch(`/api/v1/tasks/${taskId}`).send({
      title: 'Stale write',
      version: 999,
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');

    const emptyBulk = await owner.agent.patch('/api/v1/tasks/bulk/update').send({ ids: [taskId] });
    expect(emptyBulk.status).toBe(400);

    const badBulkAssignee = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids: [taskId],
      assigneeId: outsider.user.id,
    });
    expect(badBulkAssignee.status).toBe(400);

    const cycle = await owner.agent.post(`/api/v1/tasks/${cycleA.body.task.id}/dependencies`).send({
      blockingId: cycleB.body.task.id,
      type: 'BLOCKS',
    });
    expect(cycle.status).toBe(400);

    await delay(300);
    expect(events).toEqual([]);
    memberSocket.disconnect();
  });

  it('broadcasts dependency additions and removals', async () => {
    const memberSocket = socketClient(member.cookie);
    await waitForConnect(memberSocket);
    await expect(subscribe(memberSocket, workspace.id)).resolves.toEqual({ ok: true });

    const blocked = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Dependent task' });
    const blocker = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Blocking task' });
    expect(blocked.status).toBe(201);
    expect(blocker.status).toBe(201);

    const addedPromise = waitForEvent(
      memberSocket,
      'task:updated',
      (event) => event.task?.id === blocked.body.task.id && event.changes?.dependencies?.updated === true
    );
    const added = await owner.agent.post(`/api/v1/tasks/${blocked.body.task.id}/dependencies`).send({
      blockingId: blocker.body.task.id,
      type: 'BLOCKS',
    });
    expect(added.status).toBe(201);
    await addedPromise;

    const removedPromise = waitForEvent(
      memberSocket,
      'task:updated',
      (event) => event.task?.id === blocked.body.task.id && event.changes?.dependencies?.updated === true
    );
    const removed = await owner.agent.delete(
      `/api/v1/tasks/${blocked.body.task.id}/dependencies/${added.body.dependency.id}`
    );
    expect(removed.status).toBe(204);
    await removedPromise;
    memberSocket.disconnect();
  });

  it('does not accept arbitrary client broadcasts', async () => {
    const memberSocket = socketClient(member.cookie);
    await waitForConnect(memberSocket);
    await expect(subscribe(memberSocket, workspace.id)).resolves.toEqual({ ok: true });

    let spoofed = null;
    memberSocket.on('task:created', (payload) => { spoofed = payload; });
    memberSocket.emit('task:created', {
      type: 'task:created',
      workspaceId: workspace.id,
      task: { title: 'Forged event' },
    });
    const invalidJoin = await new Promise((resolve) => memberSocket.emit('workspace:subscribe', 'not-a-uuid', resolve));

    await delay(250);
    expect(spoofed).toBeNull();
    expect(invalidJoin).toMatchObject({ ok: false, code: 'INVALID_WORKSPACE' });
    memberSocket.disconnect();
  });

  it('broadcasts one bulk event per affected workspace and increments versions', async () => {
    const secondWorkspace = (await owner.agent.post('/api/v1/workspaces').send({ name: 'Bulk Second WS' })).body.workspace;
    const secondProject = (await owner.agent.post(`/api/v1/workspaces/${secondWorkspace.id}/projects`).send({
      name: 'Bulk Second Project',
      key: 'BL2',
    })).body.project;

    const first = await owner.agent.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Bulk one' });
    const second = await owner.agent.post(`/api/v1/projects/${secondProject.id}/tasks`).send({ title: 'Bulk two' });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const socket = socketClient(owner.cookie);
    await waitForConnect(socket);
    await expect(subscribe(socket, workspace.id)).resolves.toEqual({ ok: true });
    await expect(subscribe(socket, secondWorkspace.id)).resolves.toEqual({ ok: true });

    const events = [];
    socket.on('tasks:bulk_updated', (event) => events.push(event));
    const ids = [first.body.task.id, second.body.task.id];
    const bulk = await owner.agent.patch('/api/v1/tasks/bulk/update').send({
      ids,
      status: 'DONE',
      priority: 'HIGH',
    });
    expect(bulk.status).toBe(200);
    expect(bulk.body.updated).toBe(2);

    await delay(300);
    expect(events).toHaveLength(2);
    const byWorkspace = new Map(events.map((event) => [event.workspaceId, event]));
    expect(byWorkspace.get(workspace.id).taskIds).toEqual([first.body.task.id]);
    expect(byWorkspace.get(secondWorkspace.id).taskIds).toEqual([second.body.task.id]);
    for (const event of events) {
      expect(event.changes).toMatchObject({ status: { to: 'DONE' }, priority: { to: 'HIGH' } });
    }

    const stored = await prisma.task.findMany({ where: { id: { in: ids } }, select: { version: true } });
    expect(stored.map((task) => task.version)).toEqual([
      first.body.task.version + 1,
      second.body.task.version + 1,
    ]);
    socket.disconnect();
  });
});

describe('socket session revocation', () => {
  it('removes a socket from a workspace immediately when a member is removed', async () => {
    const sessionUser = await register('Realtime Membership');
    await prisma.workspaceMembership.create({
      data: { workspaceId: workspace.id, userId: sessionUser.user.id, role: 'MEMBER' },
    });
    const socket = socketClient(sessionUser.cookie);
    await waitForConnect(socket);
    await expect(subscribe(socket, workspace.id)).resolves.toEqual({ ok: true });

    const serverSocket = [...testIo.sockets.sockets.values()]
      .find((candidate) => candidate.data.userId === sessionUser.user.id);
    expect(serverSocket.rooms.has(`workspace:${workspace.id}`)).toBe(true);

    const removed = await owner.agent.delete(`/api/v1/workspaces/${workspace.id}/members/${sessionUser.user.id}`);
    expect(removed.status).toBe(204);
    expect(serverSocket.rooms.has(`workspace:${workspace.id}`)).toBe(false);
    expect(socket.connected).toBe(true);
    socket.disconnect();
  });

  it('revalidates workspace membership periodically while connected', async () => {
    const sessionUser = await register('Realtime Periodic Membership');
    await prisma.workspaceMembership.create({
      data: { workspaceId: workspace.id, userId: sessionUser.user.id, role: 'MEMBER' },
    });
    const socket = socketClient(sessionUser.cookie);
    await waitForConnect(socket);
    await expect(subscribe(socket, workspace.id)).resolves.toEqual({ ok: true });

    const serverSocket = [...testIo.sockets.sockets.values()]
      .find((candidate) => candidate.data.userId === sessionUser.user.id);
    expect(serverSocket.rooms.has(`workspace:${workspace.id}`)).toBe(true);

    await prisma.workspaceMembership.delete({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: sessionUser.user.id } },
    });
    await waitUntil(() => !serverSocket.rooms.has(`workspace:${workspace.id}`));
    expect(socket.connected).toBe(true);
    socket.disconnect();
  });

  it('disconnects a socket when its server session is revoked', async () => {
    const sessionUser = await register('Realtime Session');
    const socket = socketClient(sessionUser.cookie);
    await waitForConnect(socket);

    const expiredPromise = waitForEvent(socket, 'session:expired');
    const disconnectedPromise = waitForDisconnect(socket);
    await invalidateUserSessions(sessionUser.user.id);
    await expiredPromise;
    await disconnectedPromise;
  });
});
