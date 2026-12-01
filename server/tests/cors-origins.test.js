import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';

const VALID = 'a'.repeat(48);

let saved;

beforeEach(() => {
  saved = { ...process.env };
});

afterEach(() => {
  process.env = { ...saved };
});

async function loadAppWithEnv(env) {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    SESSION_SECRET: VALID,
    DATABASE_URL: 'postgresql://x:y@localhost:5432/z',
    CORS_ORIGIN: 'http://localhost:5173',
    ...env,
  });
  vi.resetModules();
  const mod = await import('../src/app.js');
  return mod.default;
}

describe('HTTP CORS honors the full allowed-origins list', () => {
  it('reflects an APP_ORIGINS-only origin on preflight and actual responses', async () => {
    const app = await loadAppWithEnv({ APP_ORIGINS: 'https://extra.example' });

    const preflight = await request(app)
      .options('/api/v1/workspaces')
      .set('Origin', 'https://extra.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(preflight.headers['access-control-allow-origin']).toBe('https://extra.example');

    const actual = await request(app)
      .get('/health/live')
      .set('Origin', 'https://extra.example');
    expect(actual.headers['access-control-allow-origin']).toBe('https://extra.example');
  });

  it('does not reflect an unlisted origin', async () => {
    const app = await loadAppWithEnv({ APP_ORIGINS: 'https://extra.example' });

    const res = await request(app)
      .get('/health/live')
      .set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
