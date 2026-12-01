import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { prisma } from './lib/prisma.js';
import { loadConfig } from './lib/config.js';
import { getSessionMiddleware } from './lib/session.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { originCheck } from './middleware/originCheck.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { workspaceRouter } from './modules/workspaces/workspace.routes.js';
import { invitationRouter } from './modules/workspaces/invitation.routes.js';
import { projectRouter } from './modules/projects/project.routes.js';
import { taskRouter } from './modules/tasks/task.routes.js';
import { commentRouter } from './modules/comments/comment.routes.js';
import { labelRouter } from './modules/labels/label.routes.js';
import { notificationRouter } from './modules/notifications/notification.routes.js';
import { searchRouter } from './modules/search/search.routes.js';
import { reportRouter } from './modules/reports/report.routes.js';
import { userRouter } from './modules/users/user.routes.js';

const config = loadConfig();
const app = express();

app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(cors({
  origin: config.allowedOrigins,
  credentials: true,
}));
app.use(express.json({ limit: '256kb' }));

app.use(getSessionMiddleware());
app.use(originCheck);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
const generalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 1000 });
app.use('/api/', generalLimiter);

app.get('/health/live', (req, res) => res.json({ status: 'ok' }));
app.get('/health/ready', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'not ready' });
  }
});

const v1 = express.Router();
v1.use('/auth', authLimiter, authRouter);
v1.use('/users', userRouter);
v1.use('/workspaces', workspaceRouter);
v1.use('/invitations', invitationRouter);
v1.use('/projects', projectRouter);
v1.use('/tasks', taskRouter);
v1.use('/labels', labelRouter);
v1.use('/notifications', notificationRouter);
v1.use('/search', searchRouter);
v1.use('/reports', reportRouter);
v1.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
app.use('/api/v1', v1);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
