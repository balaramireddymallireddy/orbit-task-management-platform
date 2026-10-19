import { describe, it, expect } from 'vitest';
import { rank } from '../src/lib/access.js';
import { hasRole } from '../src/middleware/permissions.js';

describe('role ranking', () => {
  it('orders roles correctly', () => {
    expect(rank('OWNER')).toBeGreaterThan(rank('ADMIN'));
    expect(rank('ADMIN')).toBeGreaterThan(rank('MEMBER'));
    expect(rank('MEMBER')).toBeGreaterThan(rank('GUEST'));
    expect(rank('UNKNOWN')).toBe(0);
  });

  it('hasRole enforces minimum role', () => {
    const admin = { role: 'ADMIN' };
    expect(hasRole(admin, 'MEMBER')).toBe(true);
    expect(hasRole(admin, 'ADMIN')).toBe(true);
    expect(hasRole(admin, 'OWNER')).toBe(false);
    expect(hasRole(null, 'GUEST')).toBe(false);
  });
});
