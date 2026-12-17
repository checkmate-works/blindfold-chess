import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RankedLeaderboardRow } from '@/lib/db/challenge-queries';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { readLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

import { getPublicLeaderboard } from '@/app/[locale]/(public)/leaderboard/_lib/get-public-leaderboard';
import { PAGE_SIZE } from '@/app/[locale]/(public)/leaderboard/_lib/types';

import { loadMobileLeaderboardPage, toMobileLeaderboardEntry } from './leaderboard';

vi.mock('@/lib/moderation/block');
vi.mock('@/lib/users/leaderboard-visibility', () => ({ readLeaderboardHidden: vi.fn() }));
vi.mock('@/app/[locale]/(public)/leaderboard/_lib/get-public-leaderboard', () => ({
  getPublicLeaderboard: vi.fn(),
}));

const getUserRankedRow = vi.fn();
const getQueriesForPeriod = vi.fn((_period: string) => ({ getUserRankedRow }));
vi.mock('@/app/[locale]/(public)/leaderboard/_lib/period-queries', () => ({
  getQueriesForPeriod: (period: string) => getQueriesForPeriod(period),
}));

const VIEWER = 'viewer-id';
const QUERY = { module: 'square_colors', key: 'default', period: 'weekly', page: 1 } as const;

/**
 * A row as the ranking query returns it at run time: every profile column,
 * the supporter badge included although `RankedLeaderboardRow` does not
 * declare it.
 */
function row(userId: string, rank: number, overrides: Partial<RankedLeaderboardRow> = {}) {
  return {
    rank,
    userId,
    username: `${userId}-name`,
    displayName: `${userId} Display`,
    score: 100 - rank,
    incorrectAnswers: 1,
    timeTaken: 30,
    avatarUrl: 'https://cdn.test/a.webp',
    country: 'JP',
    flair: 'flair text',
    supporterBadgeShape: 'star',
    supporterBadgeColor: 'gold',
    ...overrides,
  } as RankedLeaderboardRow;
}

const PRIVATE_FIELDS = {
  username: null,
  displayName: null,
  avatarUrl: null,
  checkedAvatarUrl: null,
  country: null,
};

const UNCHECKED_AVATAR = 'https://cdn.test/unchecked.webp?t=2';
const CHECKED_AVATAR = 'https://storage.test/checked.webp?t=1';

describe('toMobileLeaderboardEntry', () => {
  it('names another member by userId, username, display name and checked avatar only', () => {
    expect(
      toMobileLeaderboardEntry(row('other', 3, { checkedAvatarUrl: CHECKED_AVATAR }), VIEWER)
    ).toEqual({
      rank: 3,
      score: 97,
      incorrectAnswers: 1,
      timeTaken: 30,
      player: {
        userId: 'other',
        username: 'other-name',
        displayName: 'other Display',
        avatarUrl: CHECKED_AVATAR,
      },
      self: false,
    });
  });

  it('sends an avatar that passed the check, and no flair, country, supporterBadge or unchecked row.avatarUrl', () => {
    const entry = toMobileLeaderboardEntry(
      row('other', 3, { avatarUrl: UNCHECKED_AVATAR, checkedAvatarUrl: CHECKED_AVATAR }),
      VIEWER
    );
    expect(entry.player?.avatarUrl).toBe(CHECKED_AVATAR);
    const json = JSON.stringify(entry);
    for (const field of ['flair', 'country', 'supporterBadge', 'unchecked.webp', 'JP', 'gold']) {
      expect(json).not.toContain(field);
    }
  });

  it('sends avatarUrl null for an unchecked or flagged avatar, never the plain row.avatarUrl', () => {
    // The query leaves checkedAvatarUrl null for both: never judged, judged
    // `flagged`, or judged for a URL the profile no longer points at.
    for (const checkedAvatarUrl of [null, undefined]) {
      const entry = toMobileLeaderboardEntry(row('other', 3, { checkedAvatarUrl }), VIEWER);
      expect(entry.player?.avatarUrl).toBeNull();
      expect(JSON.stringify(entry)).not.toContain('cdn.test');
    }
  });

  it('draws a private member anonymous: player is null and the row carries no userId', () => {
    const entry = toMobileLeaderboardEntry(row('private', 4, PRIVATE_FIELDS), VIEWER);
    expect(entry).toMatchObject({ rank: 4, score: 96, player: null, self: false });
    expect(JSON.stringify(entry)).not.toContain('private');
  });

  it("marks the viewer's own row self, with no player", () => {
    expect(toMobileLeaderboardEntry(row(VIEWER, 2), VIEWER)).toMatchObject({
      rank: 2,
      player: null,
      self: true,
    });
  });
});

describe('loadMobileLeaderboardPage', () => {
  beforeEach(() => {
    vi.mocked(getPublicLeaderboard).mockReset();
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([]);
    vi.mocked(readLeaderboardHidden).mockReset().mockResolvedValue(false);
    getUserRankedRow.mockReset().mockResolvedValue(null);
    getQueriesForPeriod.mockClear();
  });

  it('drops the rows of members the viewer blocked and of members who blocked the viewer, leaving rank and totalCount unchanged', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({
      rows: [
        row('a', 1),
        row('blocked-by-viewer', 2),
        row('c', 3),
        row('blocker-of-viewer', 3),
        row('private-blocked', 5, PRIVATE_FIELDS),
        row('f', 6),
      ],
      totalCount: 120,
    });
    vi.mocked(getBlockedUserIds).mockResolvedValue([
      'blocked-by-viewer',
      'blocker-of-viewer',
      'private-blocked',
    ]);

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(getBlockedUserIds).toHaveBeenCalledWith(VIEWER);
    expect(result.entries.map((e) => [e.rank, e.player?.userId])).toEqual([
      [1, 'a'],
      [3, 'c'],
      [6, 'f'],
    ]);
    expect(result.totalCount).toBe(120);
    expect(result.pageSize).toBe(PAGE_SIZE);
    expect(result).toMatchObject({ module: 'square_colors', key: 'default', period: 'weekly' });
  });

  it('keeps a private member on the page as an anonymous row with no userId', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({
      rows: [row('a', 1), row('private', 2, PRIVATE_FIELDS)],
      totalCount: 2,
    });

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(result.entries[1]).toEqual({
      rank: 2,
      score: 98,
      incorrectAnswers: 1,
      timeTaken: 30,
      player: null,
      self: false,
    });
  });

  it('sends no unchecked avatar, flair, country or supporterBadge on any row', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({
      rows: [row('a', 1, { checkedAvatarUrl: null })],
      totalCount: 30,
    });
    getUserRankedRow.mockResolvedValue(row(VIEWER, 9, { checkedAvatarUrl: null }));

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(result.entries[0]?.player?.avatarUrl).toBeNull();
    const json = JSON.stringify(result);
    for (const field of ['cdn.test', 'flair', 'country', 'supporterBadge']) {
      expect(json).not.toContain(field);
    }
  });

  it("marks the viewer's row self and leaves viewerEntry null when it is on the page", async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({
      rows: [row('a', 1), row(VIEWER, 2)],
      totalCount: 2,
    });

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(result.entries[1]).toMatchObject({ rank: 2, self: true, player: null });
    expect(result.viewerEntry).toBeNull();
    expect(getUserRankedRow).not.toHaveBeenCalled();
  });

  it("puts the viewer's own row, marked self, in viewerEntry when it is not on the page", async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [row('a', 1)], totalCount: 60 });
    getUserRankedRow.mockResolvedValue(row(VIEWER, 42));

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(getQueriesForPeriod).toHaveBeenCalledWith('weekly');
    expect(getUserRankedRow).toHaveBeenCalledWith(VIEWER, 'square_colors', 'default');
    expect(result.viewerEntry).toMatchObject({ rank: 42, self: true, player: null });
    expect(result.viewerHidden).toBe(false);
  });

  it('answers viewerHidden with a null viewerEntry for a viewer hidden from the leaderboards', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [row('a', 1)], totalCount: 60 });
    vi.mocked(readLeaderboardHidden).mockResolvedValue(true);

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(result.viewerHidden).toBe(true);
    expect(result.viewerEntry).toBeNull();
    expect(getUserRankedRow).not.toHaveBeenCalled();
  });

  // `getPublicLeaderboard` answers a failed read with an empty board, so the
  // hidden flag must not hang off the board having rows.
  it('still reports viewerHidden on an empty board', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [], totalCount: 0 });
    vi.mocked(readLeaderboardHidden).mockResolvedValue(true);

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(result).toMatchObject({ entries: [], totalCount: 0, viewerHidden: true });
    expect(result.viewerEntry).toBeNull();
  });

  it('looks up no own row on an empty board, as the web does', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [], totalCount: 0 });

    const result = await loadMobileLeaderboardPage(VIEWER, QUERY);

    expect(getUserRankedRow).not.toHaveBeenCalled();
    expect(result.viewerEntry).toBeNull();
  });

  it('throws when the blocks cannot be read, rather than return a page that ignores them', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [row('a', 1)], totalCount: 1 });
    vi.mocked(getBlockedUserIds).mockRejectedValue(new Error('db down'));

    await expect(loadMobileLeaderboardPage(VIEWER, QUERY)).rejects.toThrow('db down');
  });

  it('throws when the hidden flag or the own row cannot be read', async () => {
    vi.mocked(getPublicLeaderboard).mockResolvedValue({ rows: [row('a', 1)], totalCount: 9 });
    vi.mocked(readLeaderboardHidden).mockRejectedValueOnce(new Error('hidden failed'));
    await expect(loadMobileLeaderboardPage(VIEWER, QUERY)).rejects.toThrow('hidden failed');

    getUserRankedRow.mockRejectedValueOnce(new Error('own row failed'));
    await expect(loadMobileLeaderboardPage(VIEWER, QUERY)).rejects.toThrow('own row failed');
  });
});
