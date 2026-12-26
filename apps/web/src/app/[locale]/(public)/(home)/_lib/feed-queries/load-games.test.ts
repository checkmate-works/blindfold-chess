import { describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const mockGameRows = vi.fn();
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  SOCIAL_AUTHOR_COLUMNS: {},
  presentableProfileJoinOn: vi.fn(),
  db: {
    select: () => ({ from: () => ({ leftJoin: () => ({ where: () => mockGameRows() }) }) }),
  },
}));
vi.mock('@/lib/db/like-queries', () => ({
  EMPTY_LIKE_META: { likeCount: 0, likedByMe: false },
  GAME_LIKE_TARGET: 'game',
  getLikeMetaMap: async () => new Map(),
}));
vi.mock('@/lib/db/reply-meta-queries', () => ({
  EMPTY_REPLY_META: {},
  getGameCommentMetaMap: async () => new Map(),
}));
vi.mock('@/lib/ai-review/queries', () => ({ getReviewedGameIdSet: async () => new Set() }));

const { loadGamesForFeed } = await import('./load-games');

const row = (id: string, moves: string[]) => ({
  id,
  title: 'A game',
  startingFen: null,
  moves,
  playSettings: {
    boardVisibility: 'never',
    showOwnPieces: true,
    showOpponentPieces: true,
    pieceShapeMode: 'normal',
    pieceColors: 'normal',
    pawnHideMode: 'none',
  },
  playerColor: 'black',
  result: 'win',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  author: null,
});

describe('loadGamesForFeed', () => {
  it('gives the position each game ended in, and none for one that cannot be replayed', async () => {
    mockGameRows.mockResolvedValue([row('played', ['e4', 'e5']), row('broken', ['e4', 'e4'])]);

    const map = await loadGamesForFeed(['played', 'broken'], undefined);

    expect(map.get('played')).toMatchObject({
      finalFen: expect.stringMatching(/^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\//),
      playerColor: 'black',
      // The board was hidden, so both sides' pieces are drawn as ghosts.
      thumbnailDisplay: {
        ownColor: 'b',
        showOwnPieces: false,
        showOpponentPieces: false,
        hiddenPieceStyle: 'ghost',
      },
    });
    expect(map.get('played')).not.toHaveProperty('moves');
    expect(map.get('broken')?.finalFen).toBeNull();
  });
});
