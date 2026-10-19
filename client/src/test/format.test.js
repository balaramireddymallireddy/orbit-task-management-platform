import { describe, it, expect } from 'vitest';
import { initials, isOverdue } from '../lib/format.js';

describe('format utilities', () => {
  it('builds initials', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
    expect(initials('')).toBe('?');
  });
  it('detects overdue tasks', () => {
    const past = new Date(Date.now() - 86400000).toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();
    expect(isOverdue(past, 'TODO')).toBe(true);
    expect(isOverdue(past, 'DONE')).toBe(false);
    expect(isOverdue(future, 'TODO')).toBe(false);
    expect(isOverdue(null, 'TODO')).toBe(false);
  });
});
