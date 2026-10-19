import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import crypto from 'crypto';

const prisma = new PrismaClient();

const now = Date.now();
const day = (n) => new Date(now + n * 86400000);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== 'true') {
    throw new Error('Refusing to seed a production database. Set ALLOW_SEED=true to override.');
  }

  // Remove the old placeholder dataset (demo@example.com) if it is still around.
  const oldDemo = await prisma.user.findUnique({ where: { email: 'demo@example.com' } });
  if (oldDemo) {
    await prisma.workspace.deleteMany({ where: { ownerId: oldDemo.id } });
    await prisma.user.delete({ where: { id: oldDemo.id } });
    console.log('Removed placeholder demo account.');
  }

  const email = process.env.SEED_EMAIL || 'alex@meridian.io';
  const password = process.env.SEED_PASSWORD || crypto.randomBytes(6).toString('base64url');
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const sharedHash = await argon2.hash(crypto.randomBytes(12).toString('base64url'), { type: argon2.argon2id });

  const user = await prisma.user.upsert({
    where: { email },
    update: { name: 'Alex Chen' },
    create: { name: 'Alex Chen', email, password: passwordHash, timezone: 'Europe/London' },
  });

  const teammatesSpec = [
    { name: 'Priya Nair', email: 'priya@meridian.io', role: 'ADMIN' },
    { name: 'Marcus Webb', email: 'marcus@meridian.io', role: 'MEMBER' },
    { name: 'Sofia Almeida', email: 'sofia@meridian.io', role: 'MEMBER' },
  ];
  const teammates = {};
  for (const t of teammatesSpec) {
    teammates[t.name] = await prisma.user.upsert({
      where: { email: t.email },
      update: { name: t.name },
      create: { name: t.name, email: t.email, password: sharedHash },
    });
  }
  const people = { 'Alex Chen': user, ...teammates };

  let workspace = await prisma.workspace.findFirst({ where: { ownerId: user.id, name: 'Meridian' } });
  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        name: 'Meridian',
        slug: `${slug('meridian')}-${crypto.randomBytes(3).toString('hex')}`,
        color: '#0d9488',
        ownerId: user.id,
        memberships: {
          create: [
            { userId: user.id, role: 'OWNER' },
            ...teammatesSpec.map((t) => ({ userId: teammates[t.name].id, role: t.role })),
          ],
        },
      },
    });
  }

  const labelSpecs = [
    ['bug', '#ef4444'], ['feature', '#0d9488'], ['design', '#8b5cf6'],
    ['research', '#0ea5e9'], ['infrastructure', '#f59e0b'], ['tech-debt', '#64748b'],
  ];
  const labels = {};
  for (const [name, color] of labelSpecs) {
    labels[name] = await prisma.label.upsert({
      where: { workspaceId_name: { workspaceId: workspace.id, name } },
      update: { color },
      create: { workspaceId: workspace.id, name, color },
    });
  }

  const projectSpecs = [
    {
      name: 'Web App', key: 'WEB', lead: 'Alex Chen', color: '#0d9488',
      description: 'The customer-facing web application: board, list, calendar and analytics.',
      tasks: [
        { title: 'Rebuild task drawer with inline editing', status: 'IN_PROGRESS', priority: 'HIGH', assignee: 'Alex Chen', due: 2, estimate: 5, labels: ['feature', 'design'] },
        { title: 'Add keyboard shortcuts to the command palette', status: 'IN_REVIEW', priority: 'MEDIUM', assignee: 'Priya Nair', due: 1, estimate: 3, labels: ['feature'] },
        { title: 'Fix date picker losing timezone on save', status: 'TODO', priority: 'URGENT', assignee: 'Marcus Webb', due: 0, estimate: 2, labels: ['bug'] },
        { title: 'Virtualise long task lists for large projects', status: 'BACKLOG', priority: 'MEDIUM', assignee: 'Alex Chen', due: 12, estimate: 8, labels: ['tech-debt'] },
        { title: 'Ship workspace-wide search results page', status: 'DONE', priority: 'HIGH', assignee: 'Priya Nair', due: -3, estimate: 5, labels: ['feature'] },
        { title: 'Improve contrast on muted text tokens', status: 'DONE', priority: 'LOW', assignee: 'Sofia Almeida', due: -6, estimate: 1, labels: ['design'] },
        { title: 'Handle 429 rate limits with a retry banner', status: 'TODO', priority: 'HIGH', assignee: 'Marcus Webb', due: 3, estimate: 3, labels: ['bug', 'infrastructure'] },
        { title: 'Add empty states for every project view', status: 'IN_PROGRESS', priority: 'LOW', assignee: 'Sofia Almeida', due: 6, estimate: 2, labels: ['design'] },
      ],
    },
    {
      name: 'Mobile App', key: 'MOB', lead: 'Priya Nair', color: '#0ea5e9',
      description: 'iOS and Android client for on-the-go updates.',
      tasks: [
        { title: 'Offline queue for task status changes', status: 'IN_PROGRESS', priority: 'URGENT', assignee: 'Priya Nair', due: 4, estimate: 8, labels: ['feature'] },
        { title: 'Push notifications for mentions', status: 'TODO', priority: 'HIGH', assignee: 'Marcus Webb', due: 5, estimate: 5, labels: ['feature', 'infrastructure'] },
        { title: 'Fix pull-to-refresh jitter on Android 14', status: 'TODO', priority: 'MEDIUM', assignee: 'Priya Nair', due: 1, estimate: 2, labels: ['bug'] },
        { title: 'Evaluate biometric unlock for the session', status: 'BACKLOG', priority: 'LOW', assignee: 'Sofia Almeida', due: 20, estimate: 3, labels: ['research'] },
        { title: 'App Store screenshots and copy', status: 'DONE', priority: 'MEDIUM', assignee: 'Sofia Almeida', due: -5, estimate: 2, labels: ['design'] },
      ],
    },
    {
      name: 'Design System', key: 'DS', lead: 'Sofia Almeida', color: '#8b5cf6',
      description: 'Shared tokens, components and documentation.',
      tasks: [
        { title: 'Publish the spacing and radius scale', status: 'DONE', priority: 'MEDIUM', assignee: 'Sofia Almeida', due: -8, estimate: 3, labels: ['design'] },
        { title: 'Document badge and status colour pairs', status: 'IN_REVIEW', priority: 'LOW', assignee: 'Sofia Almeida', due: 2, estimate: 1, labels: ['design'] },
        { title: 'Dark mode audit of surface tokens', status: 'IN_PROGRESS', priority: 'HIGH', assignee: 'Alex Chen', due: 7, estimate: 5, labels: ['design', 'tech-debt'] },
        { title: 'Icon set: replace remaining outline gaps', status: 'BACKLOG', priority: 'LOW', assignee: 'Priya Nair', due: 15, estimate: 3, labels: ['design'] },
      ],
    },
  ];

  const created = {};
  for (const spec of projectSpecs) {
    let project = await prisma.project.findUnique({ where: { workspaceId_key: { workspaceId: workspace.id, key: spec.key } } });
    if (!project) {
      project = await prisma.project.create({
        data: {
          workspaceId: workspace.id, name: spec.name, key: spec.key, color: spec.color,
          status: 'ACTIVE', leadId: people[spec.lead].id, description: spec.description,
          startDate: day(-30), targetDate: day(45),
        },
      });
    }
    const existingCount = await prisma.task.count({ where: { projectId: project.id } });
    if (existingCount > 0) {
      created[spec.key] = { project, taskIds: [] };
      continue;
    }
    const taskIds = [];
    let i = 1;
    for (const t of spec.tasks) {
      const identifier = `${spec.key}-${i}`;
      await prisma.project.update({ where: { id: project.id }, data: { taskCounter: { increment: 1 } } });
      const task = await prisma.task.create({
        data: {
          identifier,
          projectId: project.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          type: t.labels?.includes('bug') ? 'BUG' : 'TASK',
          creatorId: user.id,
          assigneeId: people[t.assignee].id,
          position: i,
          estimate: t.estimate ?? null,
          dueDate: t.due !== undefined ? day(t.due) : null,
          startDate: t.due !== undefined ? day(t.due - 5) : null,
          completedAt: t.status === 'DONE' ? day(t.due ?? 0) : null,
          labels: { create: (t.labels || []).map((l) => ({ labelId: labels[l].id })) },
        },
      });
      taskIds.push({ id: task.id, spec: t, identifier });
      i++;
    }
    created[spec.key] = { project, taskIds };

    // Subtasks under the first in-progress task of each project.
    const parent = taskIds.find((t) => t.spec.status === 'IN_PROGRESS');
    if (parent) {
      const subs = [
        { title: 'Write the failing test first', status: 'DONE', priority: 'MEDIUM' },
        { title: 'Implement the happy path', status: 'IN_PROGRESS', priority: 'HIGH' },
        { title: 'Cover edge cases and empty data', status: 'TODO', priority: 'MEDIUM' },
      ];
      let s = 1;
      for (const sub of subs) {
        await prisma.project.update({ where: { id: project.id }, data: { taskCounter: { increment: 1 } } });
        await prisma.task.create({
          data: {
            identifier: `${spec.key}-${i}`,
            projectId: project.id,
            parentId: parent.id,
            title: sub.title,
            status: sub.status,
            priority: sub.priority,
            creatorId: user.id,
            assigneeId: user.id,
            position: s,
            completedAt: sub.status === 'DONE' ? day(-1) : null,
          },
        });
        i++;
        s++;
      }
    }
  }

  // A few comments to make the activity feel lived-in.
  const webInProgress = created.WEB?.taskIds.find((t) => t.spec.status === 'IN_PROGRESS');
  if (webInProgress) {
    await prisma.taskComment.createMany({
      data: [
        { taskId: webInProgress.id, authorId: teammates['Priya Nair'].id, body: 'Split the title and description saves so they stop racing each other.' },
        { taskId: webInProgress.id, authorId: user.id, body: 'Good call — I will debounce the title field and patch on blur.' },
      ],
    });
  }
  const mobTodo = created.MOB?.taskIds.find((t) => t.spec.priority === 'HIGH');
  if (mobTodo) {
    await prisma.taskComment.create({
      data: { taskId: mobTodo.id, authorId: user.id, body: 'Needs a product decision on quiet hours before we build this.' },
    });
  }

  // Activity feed entries for the dashboard.
  const recent = [created.WEB, created.MOB, created.DS]
    .flatMap((c) => (c ? c.taskIds : []))
    .filter((t) => t.spec.status === 'DONE' || t.spec.status === 'IN_PROGRESS')
    .slice(0, 6);
  const activityTypes = ['task.completed', 'task.status_changed', 'comment.created', 'task.created'];
  let ai = 0;
  for (const t of recent) {
    await prisma.activityEvent.create({
      data: {
        workspaceId: workspace.id,
        taskId: t.id,
        actorId: people[t.spec.assignee]?.id || user.id,
        type: activityTypes[ai % activityTypes.length],
        metadata: { title: t.spec.title },
        createdAt: new Date(now - (ai + 1) * 5400000),
      },
    });
    ai++;
  }

  console.log(`Seed complete.
  Email:     ${email}
  Password:  ${process.env.SEED_PASSWORD ? '(from SEED_PASSWORD)' : password}
  Workspace: ${workspace.name}
  Projects:  ${projectSpecs.map((p) => p.key).join(', ')}
  Team:      ${['Alex Chen', ...teammatesSpec.map((t) => t.name)].join(', ')}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
