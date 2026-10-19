import { describe, it, expect } from 'vitest';
import { createTaskSchema } from '../src/modules/tasks/task.service.js';

describe('task validation', () => {
  it('rejects blank titles', () => {
    expect(createTaskSchema.safeParse({ title: '   ' }).success).toBe(false);
  });
  it('accepts a minimal task and applies no defaults incorrectly', () => {
    const r = createTaskSchema.safeParse({ title: 'Fix bug' });
    expect(r.success).toBe(true);
    expect(r.data.title).toBe('Fix bug');
  });
  it('rejects invalid priority', () => {
    expect(createTaskSchema.safeParse({ title: 'x', priority: 'SUPER' }).success).toBe(false);
  });
  it('coerces date strings', () => {
    const r = createTaskSchema.safeParse({ title: 'x', dueDate: '2026-01-01T00:00:00.000Z' });
    expect(r.success).toBe(true);
    expect(r.data.dueDate).toBeInstanceOf(Date);
  });
  it('rejects negative estimates', () => {
    expect(createTaskSchema.safeParse({ title: 'x', estimate: -5 }).success).toBe(false);
  });
});
