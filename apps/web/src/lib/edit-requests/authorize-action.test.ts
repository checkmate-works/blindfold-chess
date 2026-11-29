import { describe, expect, it } from 'vitest';

import { canActOnEditRequest } from './authorize-action';

const base = { proposerId: 'proposer', ownerId: 'owner' };

describe('canActOnEditRequest', () => {
  it('lets only the proposer withdraw', () => {
    expect(canActOnEditRequest({ ...base, action: 'withdraw', userId: 'proposer' })).toBe(true);
    expect(canActOnEditRequest({ ...base, action: 'withdraw', userId: 'owner' })).toBe(false);
  });

  it.each(['accept', 'reject'] as const)('lets only the owner %s', (action) => {
    expect(canActOnEditRequest({ ...base, action, userId: 'owner' })).toBe(true);
    expect(canActOnEditRequest({ ...base, action, userId: 'proposer' })).toBe(false);
  });

  it('matches nobody as a deleted proposer', () => {
    expect(
      canActOnEditRequest({ ...base, proposerId: null, action: 'withdraw', userId: 'proposer' })
    ).toBe(false);
  });
});
