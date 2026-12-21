import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getBlockedUserIds } from '@/lib/moderation/block';
import { readLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

import type { ExpLeaderboardRow } from '@/app/[locale]/(public)/leaderboard/exp/_lib/exp-ranking';
import { getExpRanking } from '@/app/[locale]/(public)/leaderboard/exp/_lib/exp-ranking';
import { getExpViewerRank } from '@/app/[locale]/(public)/leaderboard/exp/_lib/exp-viewer-rank';

import { loadMobileExpLeaderboardPage, toMobileExpLeaderboardEntry } from './exp-leaderboard';

vi.mock('@/lib/moderation/block');
vi.mock('@/lib/users/leaderboard-visibility', () => ({ readLeaderboardHidden: vi.fn() }));
vi.mock('@/app/[locale]/(public)/leaderboard/exp/_lib/exp-ranking', () => ({
  getExpRanking: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/leaderboard/exp/_lib/exp-viewer-rank', () => ({
  getExpViewerRank: vi.fn(),
}));

const VIEWER = 'viewer-id';
const CHECKED_AVATAR = 'https://storage.test/checked.webp?t=1';

/** A row as the ranking returns it, with the plain (unchecked) avatar too. */
function row(userId: string, rank: number, overrides: Partial<ExpLeaderboardRow> = {}) {
  return {
    userId,
    rank,
    username: `${userId}-name`,
    displayName: `${userId} Display`,
    avatarUrl: 'https://cdn.test/unchecked.webp',
    checkedAvatarUrl: null,
    totalExp: 1000 - rank,
    level: 7,
    ...overrides,
  } satisfies ExpLeaderboardRow;
}

/** `count` rows ranked 1.. by user ids `u1`, `u2`, …. */
const ranking = (count: number) => Array.from({ length: count }, (_, i) => row(`u${i + 1}`, i + 1));

describe('toMobileExpLeaderboardEntry', () => {
  it('names another member by id, names and checked avatar only', () => {
    expect(
      toMobileExpLeaderboardEntry(row('other', 2, { checkedAvatarUrl: CHECKED_AVATAR }), VIEWER)
    ).toEqual({
      rank: 2,
      totalExp: 998,
      level: 7,
      player: {
        userId: 'other',
        username: 'other-name',
        displayName: 'other Display',
        avatarUrl: CHECKED_AVATAR,
      },
      self: false,
    });
  });

  it('sends no avatar for one that has not passed the check', () => {
    expect(toMobileExpLeaderboardEntry(row('other', 2), VIEWER).player?.avatarUrl).toBeNull();
  });

  it('keeps a private member anonymous, with no id', () => {
    const entry = toMobileExpLeaderboardEntry(
      row('private', 4, { username: null, displayName: null, avatarUrl: null }),
      VIEWER
    );
    expect(entry).toEqual({ rank: 4, totalExp: 996, level: 7, player: null, self: false });
  });

  it("sends the viewer's own row without a player", () => {
    expect(toMobileExpLeaderboardEntry(row(VIEWER, 1), VIEWER)).toMatchObject({
      player: null,
      self: true,
    });
  });
});

describe('loadMobileExpLeaderboardPage', () => {
  beforeEach(() => {
    vi.mocked(getExpRanking).mockReset().mockResolvedValue(ranking(50));
    vi.mocked(getBlockedUserIds).mockReset().mockResolvedValue([]);
    vi.mocked(readLeaderboardHidden).mockReset().mockResolvedValue(false);
    vi.mocked(getExpViewerRank).mockReset().mockResolvedValue(null);
  });

  it('cuts the ranking into pages of 20, counting all 50', async () => {
    const page = await loadMobileExpLeaderboardPage(VIEWER, { period: 'weekly', page: 3 });

    expect(getExpRanking).toHaveBeenCalledWith('weekly');
    expect(page).toMatchObject({ period: 'weekly', page: 3, pageSize: 20, totalCount: 50 });
    expect(page.entries.map((e) => e.rank)).toEqual(Array.from({ length: 10 }, (_, i) => 41 + i));
  });

  it('drops the members in a block relationship and keeps the ranks and count', async () => {
    vi.mocked(getBlockedUserIds).mockResolvedValue(['u2']);

    const page = await loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 });

    expect(page.entries.map((e) => e.player?.userId)).not.toContain('u2');
    expect(page.entries[1]?.rank).toBe(3);
    expect(page.totalCount).toBe(50);
  });

  it("takes the viewer's row from the ranking when it is on another page", async () => {
    vi.mocked(getExpRanking).mockResolvedValue([...ranking(30), row(VIEWER, 31)]);

    const page = await loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 });

    expect(page.viewerEntry).toMatchObject({ rank: 31, self: true, player: null });
    expect(getExpViewerRank).not.toHaveBeenCalled();
  });

  it('sends no viewerEntry when the viewer is on this page', async () => {
    vi.mocked(getExpRanking).mockResolvedValue([row(VIEWER, 1), ...ranking(3)]);

    const page = await loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 });

    expect(page.viewerEntry).toBeNull();
    expect(page.entries[0]).toMatchObject({ self: true, player: null });
  });

  it('ranks a viewer outside the 50 over every member', async () => {
    vi.mocked(getExpViewerRank).mockResolvedValue({ rank: 120, totalExp: 40, level: 2 });

    const page = await loadMobileExpLeaderboardPage(VIEWER, { period: 'monthly', page: 1 });

    expect(getExpViewerRank).toHaveBeenCalledWith(VIEWER, 'monthly');
    expect(page.viewerEntry).toEqual({
      rank: 120,
      totalExp: 40,
      level: 2,
      player: null,
      self: true,
    });
  });

  it('looks up no row for a hidden viewer or on an empty ranking', async () => {
    vi.mocked(readLeaderboardHidden).mockResolvedValue(true);
    const hidden = await loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 });
    expect(hidden).toMatchObject({ viewerHidden: true, viewerEntry: null });

    vi.mocked(readLeaderboardHidden).mockResolvedValue(false);
    vi.mocked(getExpRanking).mockResolvedValue([]);
    const empty = await loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 });
    expect(empty).toMatchObject({ totalCount: 0, entries: [], viewerEntry: null });

    expect(getExpViewerRank).not.toHaveBeenCalled();
  });

  it("throws when the viewer's blocks cannot be read", async () => {
    vi.mocked(getBlockedUserIds).mockRejectedValue(new Error('down'));

    await expect(
      loadMobileExpLeaderboardPage(VIEWER, { period: 'all-time', page: 1 })
    ).rejects.toThrow('down');
  });
});
