import { describe, expect, it } from 'vitest';

import { isEditedSinceCreation } from './edited-since-creation';

const createdAt = new Date('2026-01-01T00:00:00.000Z');
const row = (ms: number) => ({ createdAt, updatedAt: new Date(createdAt.getTime() + ms) });

describe('isEditedSinceCreation', () => {
  it('takes writes within a second of the creation as part of it', () => {
    expect(isEditedSinceCreation(row(0))).toBe(false);
    expect(isEditedSinceCreation(row(1000))).toBe(false);
  });

  it('takes a later write as an edit', () => {
    expect(isEditedSinceCreation(row(1001))).toBe(true);
  });
});
