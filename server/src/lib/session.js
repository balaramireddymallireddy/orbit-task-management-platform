import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { loadConfig } from './config.js';

const PgSession = connectPgSimple(session);

let cached;

export function getSessionMiddleware() {
  if (cached) return cached;
  const config = loadConfig();
  cached = session({
    store: new PgSession({
      conString: process.env.DATABASE_URL,
      createTableIfMissing: true,
    }),
    name: 'sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: config.cookieSecure,
      httpOnly: true,
      sameSite: config.cookieSecure ? 'strict' : 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  });
  return cached;
}
