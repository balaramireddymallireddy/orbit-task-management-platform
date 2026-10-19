import 'dotenv/config';

process.env.NODE_ENV = 'test';
const base = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/task_manager';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL || base.replace(/\/[^/?]+(\?|$)/, '/task_manager_test$1');
process.env.SESSION_SECRET = 'test-secret-key-that-is-long-enough-for-validation';
process.env.COOKIE_SECURE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';
