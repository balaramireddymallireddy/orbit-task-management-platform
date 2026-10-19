import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];
const lenientEmails = () => emails.filter(Boolean);

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: lenientEmails() } } } });
  await prisma.user.deleteMany({ where: { email: { in: lenientEmails() } } });
  await prisma.$disconnect();
});

describe('GET /users/search requires workspace membership (M-01 regression)', () => {
  it('denies a non-member and allows a member', async () => {
    const emailA = `m1a_${rnd()}@test.dev`;
    const emailB = `m1b_${rnd()}@test.dev`;
    emails.push(emailA, emailB);

    const a = request.agent(app);
    const b = request.agent(app);
    await a.post('/api/v1/auth/register').send({ name: 'A', email: emailA, password: pw });
    await b.post('/api/v1/auth/register').send({ name: 'B', email: emailB, password: pw });
    const wsA = (await a.post('/api/v1/workspaces').send({ name: 'A WS' })).body.workspace;

    const denied = await b.get(`/api/v1/users/search?workspaceId=${wsA.id}&q=a`);
    expect(denied.status).toBe(404);

    const allowed = await a.get(`/api/v1/users/search?workspaceId=${wsA.id}&q=a`);
    expect(allowed.status).toBe(200);
    expect(Array.isArray(allowed.body.users)).toBe(true);
  });
});

describe('session regeneration on login (M-02 regression)', () => {
  it('issues a new session id when logging in from a fixed session id', async () => {
    const email = `m2_${rnd()}@test.dev`;
    emails.push(email);
    await request(app).post('/api/v1/auth/register').send({ name: 'M2', email, password: pw });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Cookie', 'sid=attacker-fixed-session-id')
      .send({ email, password: pw });
    expect(res.status).toBe(200);
    const issued = res.headers['set-cookie']?.[0] || '';
    expect(issued).not.toContain('attacker-fixed-session-id');
  });
});

describe('password change invalidates other sessions (M-03 regression)', () => {
  it('keeps the current session and drops the others', async () => {
    const email = `m3_${rnd()}@test.dev`;
    emails.push(email);
    const one = request.agent(app);
    const two = request.agent(app);
    await one.post('/api/v1/auth/register').send({ name: 'M3', email, password: pw });

    const login = await two.post('/api/v1/auth/login').send({ email, password: pw });
    expect(login.status).toBe(200);
    expect((await two.get('/api/v1/auth/me')).status).toBe(200);

    const change = await one.post('/api/v1/auth/change-password').send({ currentPassword: pw, newPassword: 'newpassword456' });
    expect(change.status).toBe(204);

    expect((await one.get('/api/v1/auth/me')).status).toBe(200);
    expect((await two.get('/api/v1/auth/me')).status).toBe(401);
  });
});

describe('password reset invalidates sessions (M-03 regression)', () => {
  it('drops existing sessions after a reset', async () => {
    const email = `m3r_${rnd()}@test.dev`;
    emails.push(email);
    const agent = request.agent(app);
    const reg = await agent.post('/api/v1/auth/register').send({ name: 'M3R', email, password: pw });
    const userId = reg.body.user.id;

    const token = crypto.randomBytes(32).toString('hex');
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        userId,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'resetpassword789' });
    expect(reset.status).toBe(204);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
});
