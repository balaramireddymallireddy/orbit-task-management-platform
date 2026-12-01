import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig } from '../src/lib/config.js';

const VALID = 'a'.repeat(48);

let saved;

beforeEach(() => {
  saved = { ...process.env };
});

afterEach(() => {
  process.env = { ...saved };
});

describe('configuration fails closed (H-02 regression)', () => {
  it('rejects a missing SESSION_SECRET', () => {
    delete process.env.SESSION_SECRET;
    expect(() => loadConfig()).toThrow(/SESSION_SECRET is required/);
  });

  it('rejects a short SESSION_SECRET', () => {
    process.env.SESSION_SECRET = 'short';
    expect(() => loadConfig()).toThrow(/at least 32 characters/);
  });

  it('rejects known placeholder secrets', () => {
    for (const value of ['dev-only-secret', 'dev-local-secret-change-me']) {
      process.env.SESSION_SECRET = value;
      expect(() => loadConfig()).toThrow(/placeholder/);
    }
  });

  it('rejects a missing DATABASE_URL', () => {
    process.env.SESSION_SECRET = VALID;
    delete process.env.DATABASE_URL;
    expect(() => loadConfig()).toThrow(/DATABASE_URL is required/);
  });

  it('requires COOKIE_SECURE in production', () => {
    process.env.SESSION_SECRET = VALID;
    process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'false';
    expect(() => loadConfig()).toThrow(/COOKIE_SECURE/);
  });

  it('rejects the auth bypass variable in production', () => {
    process.env.SESSION_SECRET = VALID;
    process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'true';
    process.env.AUTH_BYPASS_EMAIL = 'alex@meridian.io';
    expect(() => loadConfig()).toThrow(/AUTH_BYPASS_EMAIL/);
  });

  it('accepts a valid configuration', () => {
    process.env.SESSION_SECRET = VALID;
    process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
    process.env.NODE_ENV = 'test';
    const config = loadConfig();
    expect(config.sessionSecret).toBe(VALID);
    expect(config.isProduction).toBe(false);
  });

  it('defaults to a restrictive localhost origin when CORS_ORIGIN is missing', () => {
    process.env.SESSION_SECRET = VALID;
    process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
    delete process.env.CORS_ORIGIN;
    delete process.env.APP_ORIGINS;
    const config = loadConfig();
    expect(config.corsOrigin).toEqual(['http://localhost:5173']);
    expect(config.allowedOrigins).toEqual(['http://localhost:5173']);
    expect(config.allowedOrigins).not.toContain('*');
  });

  it('merges CORS_ORIGIN and APP_ORIGINS into an exact-match allowlist', () => {
    process.env.SESSION_SECRET = VALID;
    process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
    process.env.CORS_ORIGIN = 'https://app.example.com, http://localhost:5173';
    process.env.APP_ORIGINS = 'https://app.example.com, https://admin.example.com';
    const config = loadConfig();
    expect(config.allowedOrigins).toEqual([
      'https://app.example.com',
      'http://localhost:5173',
      'https://admin.example.com',
    ]);
    expect(config.allowedOrigins).not.toContain('*');
  });
});
