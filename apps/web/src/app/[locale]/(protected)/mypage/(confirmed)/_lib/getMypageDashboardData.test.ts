import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getMypageDashboardData } from './getMypageDashboardData';

// ---------------------------------------------------------------------------
// Mock setup
//
// Uses `vi.hoisted` so the shared state is initialized before the hoisted
// `vi.mock(...)` factories run. The mocked `db.select().from(table)` branches
// on sentinel table references to return the appropriate rows per table.
// ---------------------------------------------------------------------------

const hoisted = vi.hoisted(() => {
  const profilesTable = { __table: 'profiles' };
  const userExpTable = { __table: 'user_exp' };

  const state = {
    profileRows: [] as Array<{
      username: string | undefined;
      displayName: string | null;
      avatarUrl: string | null;
    }>,
    userExpRows: [] as Array<{ totalExp: number }>,
  };

  return {
    profilesTable,
    userExpTable,
    state,
  };
});

vi.mock('@/lib/db', () => {
  // Track which table is being queried in a chain to return the correct rows.
  const db = {
    select: () => ({
      from: (table: unknown) => {
        const tableName = (table as { __table?: string })?.__table;

        // For profiles: select().from(profiles).where().limit()
        // For userExp: select().from(userExp).where().limit()

        if (tableName === 'profiles') {
          return {
            where: () => ({
              limit: () => hoisted.state.profileRows,
            }),
          };
        }

        if (tableName === 'user_exp') {
          return {
            where: () => ({
              limit: () => hoisted.state.userExpRows,
            }),
          };
        }

        // Fallback
        return {
          where: () => ({
            limit: () => [],
          }),
        };
      },
    }),
  };

  // Table sentinels
  return {
    db,
    profiles: hoisted.profilesTable,
    // Shared profile-select helpers re-exported by the real barrel. The mocked
    // db.select ignores its arguments, so simple stand-ins are sufficient.
    AUTHOR_PROFILE_COLUMNS: {
      username: 'profiles.username',
      displayName: 'profiles.display_name',
      avatarUrl: 'profiles.avatar_url',
    },
    presentableProfileJoinOn: vi.fn((ownerColumn: unknown) => [
      'presentableProfileJoinOn',
      ownerColumn,
    ]),
    userExp: hoisted.userExpTable,
  };
});

vi.mock('drizzle-orm', () => ({
  eq: (column: unknown, value: unknown) => ({ __eq: { column, value } }),
}));

// ---------------------------------------------------------------------------
// Shared reset
// ---------------------------------------------------------------------------

beforeEach(() => {
  hoisted.state.profileRows = [];
  hoisted.state.userExpRows = [];
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('getMypageDashboardData', () => {
  const userId = 'user-00000000-0000-0000-0000-000000000001';

  describe('totalExp', () => {
    it('returns the correct totalExp when user_exp record exists', async () => {
      hoisted.state.profileRows = [
        { username: 'testuser', displayName: 'Test User', avatarUrl: null },
      ];
      hoisted.state.userExpRows = [{ totalExp: 250 }];

      const result = await getMypageDashboardData(userId);

      expect(result.totalExp).toBe(250);
    });

    it('returns totalExp as 0 when user_exp record does not exist', async () => {
      hoisted.state.profileRows = [
        { username: 'testuser', displayName: 'Test User', avatarUrl: null },
      ];
      hoisted.state.userExpRows = [];

      const result = await getMypageDashboardData(userId);

      expect(result.totalExp).toBe(0);
    });

    it('handles a large totalExp value', async () => {
      hoisted.state.profileRows = [
        { username: 'testuser', displayName: 'Test User', avatarUrl: null },
      ];
      hoisted.state.userExpRows = [{ totalExp: 999999999 }];

      const result = await getMypageDashboardData(userId);

      expect(result.totalExp).toBe(999999999);
    });

    it('handles totalExp of exactly 0 in the record', async () => {
      hoisted.state.profileRows = [
        { username: 'testuser', displayName: 'Test User', avatarUrl: null },
      ];
      hoisted.state.userExpRows = [{ totalExp: 0 }];

      const result = await getMypageDashboardData(userId);

      expect(result.totalExp).toBe(0);
    });
  });

  describe('existing fields', () => {
    it('returns correct username, displayName, and avatarUrl from profile', async () => {
      hoisted.state.profileRows = [
        {
          username: 'chessmaster',
          displayName: 'Chess Master',
          avatarUrl: 'https://example.com/avatar.png',
        },
      ];
      hoisted.state.userExpRows = [{ totalExp: 100 }];

      const result = await getMypageDashboardData(userId);

      expect(result.username).toBe('chessmaster');
      expect(result.displayName).toBe('Chess Master');
      expect(result.avatarUrl).toBe('https://example.com/avatar.png');
    });

    it('returns undefined username and null displayName/avatarUrl when no profile exists', async () => {
      hoisted.state.profileRows = [];
      hoisted.state.userExpRows = [];

      const result = await getMypageDashboardData(userId);

      expect(result.username).toBeUndefined();
      expect(result.displayName).toBeNull();
      expect(result.avatarUrl).toBeNull();
    });

    it('returns null displayName when profile has null displayName', async () => {
      hoisted.state.profileRows = [{ username: 'testuser', displayName: null, avatarUrl: null }];
      hoisted.state.userExpRows = [];

      const result = await getMypageDashboardData(userId);

      expect(result.displayName).toBeNull();
      expect(result.avatarUrl).toBeNull();
    });
  });

  describe('all fields together', () => {
    it('returns all fields correctly in a single call', async () => {
      hoisted.state.profileRows = [
        {
          username: 'grandmaster',
          displayName: 'Grand Master',
          avatarUrl: 'https://example.com/gm.jpg',
        },
      ];
      hoisted.state.userExpRows = [{ totalExp: 5000 }];

      const result = await getMypageDashboardData(userId);

      expect(result).toEqual({
        username: 'grandmaster',
        displayName: 'Grand Master',
        avatarUrl: 'https://example.com/gm.jpg',
        totalExp: 5000,
      });
    });
  });
});
