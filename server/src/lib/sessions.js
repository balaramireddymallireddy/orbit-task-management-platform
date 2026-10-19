import { prisma } from './prisma.js';

export const SESSION_TABLE = 'session';

export async function invalidateUserSessions(userId) {
  try {
    await prisma.$executeRawUnsafe(
      `DELETE FROM "${SESSION_TABLE}" WHERE (sess->>'userId') = $1`,
      userId
    );
  } catch (err) {
    if (err?.code === '42P01') return;
    throw err;
  }
}
