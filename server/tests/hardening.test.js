import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { deleteAccount } from '../src/lib/accountDeletion.js';

const rnd = () => Math.random().toString(36).slice(2, 10);
const pw = 'password123';
const emails = [];
const known = () => emails.filter(Boolean);

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { owner: { email: { in: known() } } } });
  await prisma.user.deleteMany({ where: { email: { in: known() } } });
  await prisma.$disconnect();
});

describe('cross-site request protection (L-02 regression)', () => {
  it('blocks an unsafe request marked cross-site', async () => {
    const res = await request(app)
      .post('/api/v1/workspaces')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ name: 'X' });
    expect(res.status).toBe(403);
  });

  it('blocks a disallowed Origin when Sec-Fetch-Site is absent', async () => {
    const res = await request(app)
      .post('/api/v1/workspaces')
      .set('Origin', 'https://evil.example')
      .send({ name: 'X' });
    expect(res.status).toBe(403);
  });

  it('allows a configured Origin (reaches auth, not blocked)', async () => {
    const res = await request(app)
      .post('/api/v1/workspaces')
      .set('Origin', 'http://localhost:5173')
      .send({ name: 'X' });
    expect(res.status).not.toBe(403);
    expect(res.status).toBe(401);
  });

  it('allows an explicitly configured origin even if marked cross-site', async () => {
    const res = await request(app)
      .post('/api/v1/workspaces')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Origin', 'http://localhost:5173')
      .send({ name: 'X' });
    expect(res.status).toBe(401);
  });

  it('does not affect safe methods', async () => {
    const res = await request(app).get('/health/live').set('Sec-Fetch-Site', 'cross-site');
    expect(res.status).toBe(200);
  });
});

describe('public invitation endpoint does not disclose the invitee email (L-01 regression)', () => {
  it('returns a masked email plus role and workspace', async () => {
    const ownerEmail = `inv_o_${rnd()}@test.dev`;
    emails.push(ownerEmail);
    const owner = request.agent(app);
    const reg = await owner.post('/api/v1/auth/register').send({ name: 'O', email: ownerEmail, password: pw });
    const ws = (await owner.post('/api/v1/workspaces').send({ name: 'Inv WS' })).body.workspace;
    const invitee = `invitee_${rnd()}@test.dev`;

    const invitation = await prisma.workspaceInvitation.create({
      data: {
        workspaceId: ws.id,
        email: invitee,
        role: 'MEMBER',
        token: crypto.randomBytes(24).toString('hex'),
        expiresAt: new Date(Date.now() + 86_400_000),
        inviterId: reg.body.user.id,
      },
    });

    const res = await request(app).get(`/api/v1/invitations/${invitation.token}`);
    expect(res.status).toBe(200);
    expect(res.body.invitation.email).not.toBe(invitee);
    expect(res.body.invitation.email).not.toContain(invitee.split('@')[0]);
    expect(res.body.invitation.email.endsWith('@test.dev')).toBe(true);
    expect(res.body.invitation.role).toBe('MEMBER');
    expect(res.body.invitation.workspace.name).toBe('Inv WS');
  });
});

describe('saved-view filters are bounded (L-03 regression)', () => {
  it('rejects an oversized filter value and accepts a normal one', async () => {
    const email = `sv_${rnd()}@test.dev`;
    emails.push(email);
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send({ name: 'SV', email, password: pw });
    const ws = (await agent.post('/api/v1/workspaces').send({ name: 'SV WS' })).body.workspace;

    const bad = await agent
      .post(`/api/v1/workspaces/${ws.id}/saved-views`)
      .send({ name: 'Bad', filters: { search: 'x'.repeat(500) } });
    expect(bad.status).toBe(400);

    const good = await agent
      .post(`/api/v1/workspaces/${ws.id}/saved-views`)
      .send({ name: 'Good', filters: { status: ['TODO', 'DONE'], search: 'fix' } });
    expect(good.status).toBe(201);
  });
});

describe('account deletion completes without foreign-key errors (L-05 regression)', () => {
  it('transfers an owned workspace to the next member and keeps their tasks valid', async () => {
    const ownerEmail = `del_o_${rnd()}@test.dev`;
    const mateEmail = `del_m_${rnd()}@test.dev`;
    emails.push(ownerEmail, mateEmail);
    const owner = request.agent(app);
    const mate = request.agent(app);
    const ownerReg = await owner.post('/api/v1/auth/register').send({ name: 'Owner', email: ownerEmail, password: pw });
    const mateReg = await mate.post('/api/v1/auth/register').send({ name: 'Mate', email: mateEmail, password: pw });
    const ownerId = ownerReg.body.user.id;
    const mateId = mateReg.body.user.id;

    const ws = (await owner.post('/api/v1/workspaces').send({ name: 'Del WS' })).body.workspace;
    await prisma.workspaceMembership.create({ data: { workspaceId: ws.id, userId: mateId, role: 'ADMIN' } });
    const project = (await owner.post(`/api/v1/workspaces/${ws.id}/projects`).send({ name: 'P', key: 'DEL' })).body.project;
    await owner.post(`/api/v1/projects/${project.id}/tasks`).send({ title: 'Owned task' });

    const res = await owner.delete('/api/v1/auth/account');
    expect(res.status).toBe(204);

    expect(await prisma.user.findUnique({ where: { email: ownerEmail } })).toBeNull();
    const after = await prisma.workspace.findUnique({ where: { id: ws.id } });
    expect(after).not.toBeNull();
    expect(after.ownerId).toBe(mateId);
    expect(after.ownerId).not.toBe(ownerId);
    const dangling = await prisma.task.count({ where: { project: { workspaceId: ws.id }, creatorId: ownerId } });
    expect(dangling).toBe(0);
    const danglingActors = await prisma.activityEvent.count({ where: { workspaceId: ws.id, actorId: ownerId } });
    expect(danglingActors).toBe(0);
  });

  it('deletes a workspace owned solely by the user', async () => {
    const email = `del_solo_${rnd()}@test.dev`;
    emails.push(email);
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send({ name: 'Solo', email, password: pw });
    const ws = (await agent.post('/api/v1/workspaces').send({ name: 'Solo WS' })).body.workspace;

    const res = await agent.delete('/api/v1/auth/account');
    expect(res.status).toBe(204);
    expect(await prisma.workspace.findUnique({ where: { id: ws.id } })).toBeNull();
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
  });

  it('survives direct service use on a user with tasks and invitations', async () => {
    const email = `del_svc_${rnd()}@test.dev`;
    const invitee = `del_inv_${rnd()}@test.dev`;
    emails.push(email);
    const agent = request.agent(app);
    const reg = await agent.post('/api/v1/auth/register').send({ name: 'Svc', email, password: pw });
    const userId = reg.body.user.id;
    const ws = (await agent.post('/api/v1/workspaces').send({ name: 'Svc WS' })).body.workspace;
    await prisma.workspaceInvitation.create({
      data: { workspaceId: ws.id, email: invitee, role: 'MEMBER', token: crypto.randomBytes(24).toString('hex'), expiresAt: new Date(Date.now() + 86_400_000), inviterId: userId },
    });

    await expect(deleteAccount(userId)).resolves.toBeUndefined();
    expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    const invites = await prisma.workspaceInvitation.count({ where: { inviterId: userId } });
    expect(invites).toBe(0);
  });
});
