import type {
  MobileChunkSummary,
  MobileMemberArticleSummary,
  MobileSharedGameSummary,
  MobileTopicPost,
} from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import {
  type FeedContents,
  type FeedRow,
  readLikeableFeedItem,
  setMobileFeedItemLike,
  toMobileFeedItem,
} from './feed';

vi.mock('@/lib/db', async () => ({ ...(await actualDbSchema()), db: {} }));
vi.mock('@/lib/moderation/block');
vi.mock('./chunks', () => ({}));
vi.mock('./member-articles', () => ({}));
vi.mock('./shared-games', () => ({}));
vi.mock('./topic-posts', () => ({}));
vi.mock('./topic-comments', () => ({}));
vi.mock('@/lib/openings/master-queries', () => ({}));

const getLikeMeta = vi.fn();
vi.mock('@/lib/db/like-queries', () => ({
  EMPTY_LIKE_META: { likeCount: 0, likedByMe: false },
  getLikeMeta: (...args: unknown[]) => getLikeMeta(...args),
  getLikeMetaMap: vi.fn(),
}));

const toggleEntityLikeForUser = vi.fn();
vi.mock('@/lib/db/like-actions', () => ({
  toggleEntityLikeForUser: (...args: unknown[]) => toggleEntityLikeForUser(...args),
}));

const togglePositionLikeForUser = vi.fn();
vi.mock('@/lib/positions/like-actions', () => ({
  POSITION_LIKE_TARGET: 'position',
  togglePositionLikeForUser: (...args: unknown[]) => togglePositionLikeForUser(...args),
}));

const getLiveRankUpdateOwner = vi.fn();
vi.mock('@/app/[locale]/(public)/(home)/_lib/rank-update-owner', () => ({
  getLiveRankUpdateOwner: (...args: unknown[]) => getLiveRankUpdateOwner(...args),
}));

const getJoinAnnouncementOwnerId = vi.fn();
vi.mock('@/lib/feed-items/member-joined-mutations', () => ({
  getJoinAnnouncementOwnerId: (...args: unknown[]) => getJoinAnnouncementOwnerId(...args),
}));

const VIEWER = '11111111-1111-4111-8111-111111111111';
const ACTOR = '22222222-2222-4222-8222-222222222222';
const ITEM = '33333333-3333-4333-8333-333333333333';
const ENTITY = '44444444-4444-4444-8444-444444444444';

const row = (overrides: Partial<FeedRow> = {}): FeedRow => ({
  id: ITEM,
  entityType: 'member_joined',
  entityId: ENTITY,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  metadata: {},
  actorId: ACTOR,
  username: 'actor',
  displayName: 'The Actor',
  checkedAvatarUrl: 'https://example.com/a.png',
  banned: false,
  ...overrides,
});

const contents = (overrides: Partial<FeedContents> = {}): FeedContents => ({
  posts: new Map(),
  games: new Map(),
  chunks: new Map(),
  problems: new Map(),
  articles: new Map(),
  rankUpdateLikes: new Map(),
  memberJoinedLikes: new Map(),
  ...overrides,
});

const toItem = (
  overrides: Partial<FeedRow>,
  found: Partial<FeedContents> = {},
  blocked: string[] = []
) => toMobileFeedItem(row(overrides), VIEWER, new Set(blocked), contents(found));

const BASE = {
  id: ITEM,
  createdAt: '2026-12-01T00:00:00.000Z',
  actor: {
    userId: ACTOR,
    username: 'actor',
    displayName: 'The Actor',
    avatarUrl: 'https://example.com/a.png',
  },
  self: false,
};

const RANK = { menuType: 'square_colors', leaderboardKey: 'white', rank: 2 };
const rankUpdate = (metadata: Record<string, unknown>) =>
  toItem({ entityType: 'challenge_rank_update', metadata: { ...RANK, ...metadata } });

describe('toMobileFeedItem', () => {
  it('sends an arrival with its likes and nothing else of the row', () => {
    const like = { likeCount: 2, likedByMe: true };
    expect(
      toItem({ metadata: { stored: 'x' } }, { memberJoinedLikes: new Map([[ITEM, like]]) })
    ).toEqual({ ...BASE, kind: 'memberJoined', liked: true, likeCount: 2 });
  });

  it('sends a rank update without the score and time its row holds for the web', () => {
    expect(rankUpdate({ previousRank: 5, score: 40, timeTaken: 60, isNewEntry: false })).toEqual({
      ...BASE,
      kind: 'rankUpdate',
      module: 'square_colors',
      leaderboardKey: 'white',
      rank: 2,
      previousRank: 5,
      liked: false,
      likeCount: 0,
    });
  });

  it.each([{}, { previousRank: null }, { previousRank: '5' }])(
    'reads a previous rank that is no number as a first entry (%o)',
    (metadata) => {
      expect(rankUpdate(metadata)).toMatchObject({ rank: 2, previousRank: null });
    }
  );

  it.each([
    { rank: 11 },
    { rank: '2' },
    { rank: undefined },
    { menuType: 'retired_module' },
    { leaderboardKey: undefined },
  ])('drops a rank update it cannot place on a board (%o)', (metadata) => {
    expect(rankUpdate(metadata)).toBeUndefined();
  });

  it('wraps each content its reader returned', () => {
    const post = { id: ENTITY } as MobileTopicPost;
    const game = { id: ENTITY } as MobileSharedGameSummary;
    const article = { slug: 'a' } as MobileMemberArticleSummary;
    const problem = { id: ENTITY, title: 'Mate', fen: '8/8/8/8/8/8/8/8 w - - 0 1' };

    expect(toItem({ entityType: 'topic_post' }, { posts: new Map([[ENTITY, post]]) })).toEqual({
      ...BASE,
      kind: 'topicPost',
      post,
    });
    expect(toItem({ entityType: 'game' }, { games: new Map([[ENTITY, game]]) })).toEqual({
      ...BASE,
      kind: 'sharedGame',
      game,
    });
    expect(toItem({ entityType: 'article' }, { articles: new Map([[ENTITY, article]]) })).toEqual({
      ...BASE,
      kind: 'article',
      article,
    });
    expect(
      toItem(
        { entityType: 'position' },
        { problems: new Map([[ENTITY, { problemType: 'puzzle' as const, problem }]]) }
      )
    ).toEqual({ ...BASE, kind: 'problem', problemType: 'puzzle', problem });
  });

  it('tells a chunk posted from a chunk published, and drops any other event', () => {
    const chunk = { id: ENTITY } as MobileChunkSummary;
    const chunkItem = (kind: unknown) =>
      toItem({ entityType: 'chunk', metadata: { kind } }, { chunks: new Map([[ENTITY, chunk]]) });

    expect(chunkItem('created')).toEqual({ ...BASE, kind: 'chunk', event: 'created', chunk });
    expect(chunkItem('published')).toMatchObject({ kind: 'chunk', event: 'published' });
    expect(chunkItem('archived')).toBeUndefined();
    expect(chunkItem(undefined)).toBeUndefined();
  });

  it.each(['topic_post', 'game', 'chunk', 'position', 'article'])(
    'drops an item of type %s whose content its reader did not return',
    (entityType) => {
      expect(toItem({ entityType, metadata: { kind: 'created' } })).toBeUndefined();
    }
  );

  it('drops a type it does not know', () => {
    expect(toItem({ entityType: 'streak' })).toBeUndefined();
  });

  it('drops an item whose actor the app may not name to the viewer', () => {
    expect(toItem({ username: null })).toBeUndefined();
    expect(toItem({ banned: true })).toBeUndefined();
    expect(toItem({}, {}, [ACTOR])).toBeUndefined();
  });

  it('names the viewer on their own item, and sends no actor when their profile is private', () => {
    expect(toItem({ actorId: VIEWER })).toMatchObject({ self: true, actor: { userId: VIEWER } });
    expect(toItem({ actorId: VIEWER, username: null })).toMatchObject({ self: true, actor: null });
  });
});

describe('readLikeableFeedItem', () => {
  it('finds nothing for an id that is no UUID, without a query', async () => {
    // The mocked `db` is an empty object, so any query would throw.
    expect(await readLikeableFeedItem(VIEWER, 'x')).toBeNull();
  });
});

describe('setMobileFeedItemLike', () => {
  const rank = { id: ITEM, entityId: ENTITY, entityType: 'challenge_rank_update' } as const;
  const arrival = { id: ITEM, entityId: ENTITY, entityType: 'member_joined' } as const;
  const problem = { id: ITEM, entityId: ENTITY, entityType: 'position' } as const;

  beforeEach(() => {
    getLikeMeta.mockReset().mockResolvedValue({ likeCount: 3, likedByMe: false });
    toggleEntityLikeForUser.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
    togglePositionLikeForUser.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
  });

  it('likes a rank update as the web does, notifying its player with the board', async () => {
    expect(await setMobileFeedItemLike(VIEWER, rank, true)).toEqual({ liked: true, likeCount: 4 });

    expect(getLikeMeta).toHaveBeenCalledWith('challenge_rank_update', ITEM, VIEWER);
    const [userId, target] = toggleEntityLikeForUser.mock.calls[0];
    expect(userId).toBe(VIEWER);
    expect(target).toMatchObject({
      id: ITEM,
      fieldName: 'feedItemId',
      targetType: 'challenge_rank_update',
      missingTarget: 'reject',
    });
    getLiveRankUpdateOwner.mockResolvedValueOnce({
      actorId: ACTOR,
      menuType: 'square_colors',
      leaderboardKey: 'white',
    });
    const owner = await target.fetchOwner(ITEM);
    expect(owner.userId).toBe(ACTOR);
    expect(target.notificationMeta(ITEM, owner.extra)).toEqual({
      menuType: 'square_colors',
      leaderboardKey: 'white',
    });
    getLiveRankUpdateOwner.mockResolvedValueOnce(null);
    expect(await target.fetchOwner(ITEM)).toBeNull();
  });

  it('likes an arrival as the web does, notifying the member who joined', async () => {
    await setMobileFeedItemLike(VIEWER, arrival, true);

    const [, target] = toggleEntityLikeForUser.mock.calls[0];
    expect(target).toMatchObject({ targetType: 'member_joined', missingTarget: 'reject' });
    getJoinAnnouncementOwnerId.mockResolvedValueOnce(ACTOR);
    const owner = await target.fetchOwner(ITEM);
    expect(owner.userId).toBe(ACTOR);
    expect(target.notificationMeta(ITEM, owner.extra)).toEqual({});
    getJoinAnnouncementOwnerId.mockResolvedValueOnce(null);
    expect(await target.fetchOwner(ITEM)).toBeNull();
  });

  it("likes a problem itself, as its own page does, not the feed's row", async () => {
    expect(await setMobileFeedItemLike(VIEWER, problem, true)).toEqual({
      liked: true,
      likeCount: 4,
    });
    expect(getLikeMeta).toHaveBeenCalledWith('position', ENTITY, VIEWER);
    expect(togglePositionLikeForUser).toHaveBeenCalledExactlyOnceWith(VIEWER, ENTITY);
    expect(toggleEntityLikeForUser).not.toHaveBeenCalled();
  });

  it('changes nothing when the like is already in the state asked for', async () => {
    expect(await setMobileFeedItemLike(VIEWER, problem, false)).toEqual({
      liked: false,
      likeCount: 3,
    });
    expect(togglePositionLikeForUser).not.toHaveBeenCalled();
    expect(await setMobileFeedItemLike(VIEWER, rank, false)).toEqual({
      liked: false,
      likeCount: 3,
    });
    getLikeMeta.mockResolvedValue({ likeCount: 3, likedByMe: true });
    expect(await setMobileFeedItemLike(VIEWER, arrival, true)).toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(toggleEntityLikeForUser).not.toHaveBeenCalled();
  });

  it('passes a refusal of the toggle through', async () => {
    toggleEntityLikeForUser.mockResolvedValue({ error: 'notFound' });
    expect(await setMobileFeedItemLike(VIEWER, rank, true)).toEqual({ error: 'notFound' });
  });
});
