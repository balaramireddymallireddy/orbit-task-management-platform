import { loadConfig } from '../lib/config.js';

const config = loadConfig();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function normalizeOrigin(value) {
  try {
    const url = new URL(value);
    return { origin: `${url.protocol}//${url.host}`, host: url.host };
  } catch {
    return null;
  }
}

export function originCheck(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const source = req.get('origin') || req.get('referer');
  const parsed = source ? normalizeOrigin(source) : null;

  if (parsed && config.allowedOrigins.includes(parsed.origin)) return next();

  const fetchSite = req.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cross-site request blocked' } });
  }
  if (fetchSite) return next();
  if (!parsed) return next();

  const candidateHosts = [req.get('host'), req.get('x-forwarded-host')].filter(Boolean);
  if (candidateHosts.includes(parsed.host)) return next();

  return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Cross-site request blocked' } });
}
