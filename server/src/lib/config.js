const PLACEHOLDER_SECRETS = new Set([
  'dev-only-secret',
  'dev-local-secret-change-me',
  'your-secret-key-change-this-in-production',
  'replace-with-a-strong-random-secret',
  'changeme',
  'secret',
]);

const MIN_SECRET_LENGTH = 32;

function collectProblems(env) {
  const problems = [];
  if (!process.env.DATABASE_URL) problems.push('DATABASE_URL is required');

  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    problems.push('SESSION_SECRET is required');
  } else if (PLACEHOLDER_SECRETS.has(secret)) {
    problems.push('SESSION_SECRET must not be a known placeholder value');
  } else if (secret.length < MIN_SECRET_LENGTH) {
    problems.push(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  if (env === 'production') {
    if (process.env.COOKIE_SECURE !== 'true') problems.push('COOKIE_SECURE must be "true" in production');
    if (process.env.AUTH_BYPASS_EMAIL) problems.push('AUTH_BYPASS_EMAIL is not permitted');
  }
  return problems;
}

export function loadConfig() {
  const env = process.env.NODE_ENV || 'development';
  const problems = collectProblems(env);
  if (problems.length) {
    throw new Error(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
  }
  const corsOrigin = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean) || ['http://localhost:5173'];
  const extraOrigins = process.env.APP_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean) || [];
  return {
    env,
    isProduction: env === 'production',
    sessionSecret: process.env.SESSION_SECRET,
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    corsOrigin,
    allowedOrigins: [...new Set([...corsOrigin, ...extraOrigins])],
  };
}
