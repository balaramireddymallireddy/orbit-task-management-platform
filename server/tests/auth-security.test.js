import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import http from 'http';
import { io as ioClient } from 'socket.io-client';
import app from '../src/app.js';
import { initSocket } from '../src/lib/socket.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const email = `sec_${rnd()}@test.dev`;
const password = 'password123';

let agent;
let server;
let testIo;
let baseUrl;
let cookie;
let workspaceId;

function openSocket(extraHeaders = {}) {
  return ioClient(baseUrl, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders,
  });
}

beforeAll(async () => {
  agent = request.agent(app);
  const reg = await agent.post('/api/v1/auth/register').send({ name: 'Sec', email, password });
  expect(reg.status).toBe(201);
  cookie = reg.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ');
  const ws = await agent.post('/api/v1/workspaces').send({ name: 'Sec WS' });
  workspaceId = ws.body.workspace.id;

  server = http.createServer(app);
  testIo = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => testIo.close(resolve));
  await prisma.workspace.deleteMany({ where: { owner: { email } } });
  await prisma.user.deleteMany({ where: { email } });
  await prisma.$disconnect();
});

describe('HTTP authentication fails closed (F-01 regression)', () => {
  it('anonymous GET /auth/me returns 401', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('anonymous GET /workspaces returns 401', async () => {
    const res = await request(app).get('/api/v1/workspaces');
    expect(res.status).toBe(401);
  });

  it('anonymous mutation requests are rejected', async () => {
    const create = await request(app).post('/api/v1/workspaces').send({ name: 'Anon' });
    expect(create.status).toBe(401);
    const patch = await request(app).patch(`/api/v1/workspaces/${workspaceId}`).send({ name: 'x' });
    expect(patch.status).toBe(401);
    const del = await request(app).delete(`/api/v1/tasks/${workspaceId}`);
    expect(del.status).toBe(401);
  });

  it('an invalid/expired session cookie is rejected', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', 'sid=does-not-exist');
    expect(res.status).toBe(401);
  });

  it('AUTH_BYPASS_EMAIL has no effect', async () => {
    process.env.AUTH_BYPASS_EMAIL = 'alex@meridian.io';
    try {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
    } finally {
      delete process.env.AUTH_BYPASS_EMAIL;
    }
  });

  it('valid login establishes a session and logout ends it', async () => {
    const bad = await request(app).post('/api/v1/auth/login').send({ email, password: 'wrong' });
    expect(bad.status).toBe(401);

    const login = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    const loginCookie = login.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ');

    const me = await request(app).get('/api/v1/auth/me').set('Cookie', loginCookie);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);

    const out = await request(app).post('/api/v1/auth/logout').set('Cookie', loginCookie);
    expect(out.status).toBe(204);
    const after = await request(app).get('/api/v1/auth/me').set('Cookie', loginCookie);
    expect(after.status).toBe(401);
  });
});

describe('WebSocket authentication fails closed', () => {
  it('rejects unauthenticated connections', async () => {
    await new Promise((resolve, reject) => {
      const socket = openSocket();
      const done = (err) => {
        socket.close();
        err ? resolve(err) : resolve(null);
      };
      socket.on('connect', () => done(new Error('unauthenticated socket connected')));
      socket.on('connect_error', (e) => done(e));
      setTimeout(() => done(new Error('timeout')), 5000);
    }).then((result) => {
      expect(result).toBeInstanceOf(Error);
      expect(result.message).not.toBe('unauthenticated socket connected');
    });
  });

  it('rejects a bogus session cookie', async () => {
    await new Promise((resolve) => {
      const socket = openSocket({ Cookie: 'sid=bogus-session-id' });
      const finish = (connected) => {
        socket.close();
        resolve(connected);
      };
      socket.on('connect', () => finish(true));
      socket.on('connect_error', () => finish(false));
      setTimeout(() => finish(false), 5000);
    }).then((connected) => expect(connected).toBe(false));
  });

  it('accepts an authenticated session and only allows member workspace subscriptions', async () => {
    await new Promise((resolve, reject) => {
      const socket = openSocket({ Cookie: cookie });
      socket.on('connect', () => {
        socket.emit('workspace:subscribe', workspaceId, (own) => {
          socket.emit('workspace:subscribe', '00000000-0000-0000-0000-000000000000', (foreign) => {
            socket.close();
            try {
              expect(own).toEqual({ ok: true });
              expect(foreign).toEqual({ ok: false });
              resolve();
            } catch (e) {
              reject(e);
            }
          });
        });
      });
      socket.on('connect_error', (e) => reject(e));
      setTimeout(() => reject(new Error('timeout')), 5000);
    });
  });
});
