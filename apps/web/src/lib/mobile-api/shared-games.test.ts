import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import {
  type SharedGameDetailRow,
  type SharedGameSummaryRow,
  countedGameCommentsSql,
  finalFenOf,
  mobileSharedGamesLocale,
  setMobileSharedGameLike,
  shownToViewerSql,
  toMobileSharedGameDetail,
  toMobileSharedGameSummary,
} from './shared-games';

vi.mock('@/lib/db', async () => ({ ...(await actualDbSchema()), db: {} }));
vi.mock('@/lib/moderation/block');
vi.mock('next-intl/server', () => ({ getTranslations: vi.fn() }));
vi.mock('@/lib/openings/detect-game-opening', () => ({ detectGameOpening: vi.fn() }));

const getLikeMeta = vi.fn();
vi.mock('@/lib/db/like-queries', () => ({
  GAME_LIKE_TARGET: 'game',
  getLikeMeta: (...args: unknown[]) => getLikeMeta(...args),
  getLikeMetaMap: vi.fn(),
}));

const toggleEntityLikeForUser = vi.fn();
vi.mock('@/lib/db/like-actions', () => ({
  toggleEntityLikeForUser: (...args: unknown[]) => toggleEntityLikeForUser(...args),
}));

const getLiveGameAuthorId = vi.fn();
vi.mock('@/lib/db/games-read', () => ({
  getLiveGameAuthorId: (...args: unknown[]) => getLiveGameAuthorId(...args),
  sharedGamesOrderBy: vi.fn(),
}));

const VIEWER = '11111111-1111-4111-8111-111111111111';
const AUTHOR = '22222222-2222-4222-8222-222222222222';
const GAME = '33333333-3333-4333-8333-333333333333';

const EXTRAS = { openingName: 'Italian Game', likeCount: 2, liked: true, commentCount: 5 };

const row = (overrides: Partial<SharedGameSummaryRow> = {}): SharedGameSummaryRow => ({
  id: GAME,
  title: 'A quiet win',
  description: 'Notes',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  playerColor: 'white',
  result: 'win',
  engineKind: 'stockfish',
  engineElo: 1500,
  moveCount: 42,
  setupPlies: 6,
  cleanRate: 90,
  authorId: AUTHOR,
  username: 'author',
  displayName: 'The Author',
  checkedAvatarUrl: 'https://example.com/a.png',
  banned: false,
  textPassed: true,
  reportedByViewer: false,
  ...overrides,
});

describe('finalFenOf', () => {
  const ENDGAME = '8/8/8/8/8/8/4P3/K6k w - - 0 1';

  it('is the position after the last move, from the standard or a set-up start', () => {
    expect(finalFenOf({ moves: ['e4', 'e5'], startingFen: null })).toMatch(
      /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w /
    );
    expect(finalFenOf({ moves: ['e4'], startingFen: ENDGAME })).toMatch(/^8\/8\/8\/8\/4P3\//);
    expect(finalFenOf({ moves: [], startingFen: ENDGAME })).toBe(ENDGAME);
  });

  it('is nothing for a game that cannot be replayed to its end', () => {
    expect(finalFenOf({ moves: ['e4', 'e4'], startingFen: null })).toBeUndefined();
    expect(finalFenOf({ moves: ['e4'], startingFen: 'not a position' })).toBeUndefined();
  });
});

describe('toMobileSharedGameSummary', () => {
  it("sends another member's checked game with its named author, field by field", () => {
    const summary = toMobileSharedGameSummary(
      { ...row(), moves: ['e4'], stored: 'x' } as SharedGameSummaryRow,
      VIEWER,
      [],
      'checked',
      EXTRAS
    );

    expect(summary).toEqual({
      id: GAME,
      title: 'A quiet win',
      description: 'Notes',
      createdAt: '2026-12-01T00:00:00.000Z',
      playerColor: 'white',
      result: 'win',
      engineKind: 'stockfish',
      engineElo: 1500,
      moveCount: 42,
      setupPlies: 6,
      cleanRate: 90,
      openingName: 'Italian Game',
      likeCount: 2,
      liked: true,
      commentCount: 5,
      author: {
        userId: AUTHOR,
        username: 'author',
        displayName: 'The Author',
        avatarUrl: 'https://example.com/a.png',
      },
      self: false,
      checked: true,
    });
  });

  describe("does not send another member's game", () => {
    it.each(['checked', 'any'] as const)(
      'whose text the check has not passed (own games: %s)',
      (ownGames) => {
        expect(
          toMobileSharedGameSummary(row({ textPassed: false }), VIEWER, [], ownGames, EXTRAS)
        ).toBeUndefined();
      }
    );

    it('published without an account', () => {
      expect(
        toMobileSharedGameSummary(
          row({ authorId: null, username: null }),
          VIEWER,
          [],
          'any',
          EXTRAS
        )
      ).toBeUndefined();
    });

    it('whose author is private or deleted (no username joined)', () => {
      expect(
        toMobileSharedGameSummary(row({ username: null }), VIEWER, [], 'any', EXTRAS)
      ).toBeUndefined();
    });

    it('whose author is suspended', () => {
      expect(
        toMobileSharedGameSummary(row({ banned: true }), VIEWER, [], 'any', EXTRAS)
      ).toBeUndefined();
    });

    it('whose author is in a block relationship with the viewer', () => {
      expect(toMobileSharedGameSummary(row(), VIEWER, [AUTHOR], 'any', EXTRAS)).toBeUndefined();
    });

    it('that the viewer has an open report on', () => {
      expect(
        toMobileSharedGameSummary(row({ reportedByViewer: true }), VIEWER, [], 'any', EXTRAS)
      ).toBeUndefined();
    });
  });

  it("sends the viewer's own unchecked game to their own reads, unnamed and unchecked", () => {
    const own = row({ authorId: VIEWER, textPassed: false });

    expect(toMobileSharedGameSummary(own, VIEWER, [], 'any', EXTRAS)).toMatchObject({
      author: null,
      self: true,
      checked: false,
    });
  });

  it("keeps the viewer's own unchecked game out of the shared list", () => {
    const own = row({ authorId: VIEWER, textPassed: false });

    expect(toMobileSharedGameSummary(own, VIEWER, [], 'checked', EXTRAS)).toBeUndefined();
    expect(
      toMobileSharedGameSummary({ ...own, textPassed: true }, VIEWER, [], 'checked', EXTRAS)
    ).toMatchObject({ self: true, checked: true, author: null });
  });
});

describe('toMobileSharedGameDetail', () => {
  const detail = (overrides: Partial<SharedGameDetailRow> = {}): SharedGameDetailRow => ({
    ...row(),
    moves: ['e4', 'e5'],
    startingFen: null,
    operationLogs: [{ ply: 0 }],
    operationTotals: { peeks: 1 },
    playSettings: undefined,
    playSettingsLog: null,
    ...overrides,
  });

  it('adds the record to the summary, a missing record as null', () => {
    expect(toMobileSharedGameDetail(detail(), VIEWER, [], EXTRAS)).toMatchObject({
      id: GAME,
      moves: ['e4', 'e5'],
      startingFen: null,
      setupPlies: 6,
      operationLogs: [{ ply: 0 }],
      operationTotals: { peeks: 1 },
      playSettings: null,
      playSettingsLog: null,
      self: false,
    });
  });

  it('shows the viewer their own unchecked game, and nobody else theirs', () => {
    expect(
      toMobileSharedGameDetail(detail({ authorId: VIEWER, textPassed: false }), VIEWER, [], EXTRAS)
    ).toMatchObject({ self: true, checked: false });
    expect(
      toMobileSharedGameDetail(detail({ textPassed: false }), VIEWER, [], EXTRAS)
    ).toBeUndefined();
  });
});

describe('shownToViewerSql', () => {
  const text = (blockedIds: string[], ownGames: 'checked' | 'any') => {
    const query = new PgDialect().sqlToQuery(shownToViewerSql(VIEWER, blockedIds, ownGames));
    return { sql: query.sql, params: query.params };
  };

  it('requires a public live game, a passed text, a named unsuspended author and no open report', () => {
    const { sql, params } = text([], 'checked');

    expect(sql).toContain('"games"."deleted_at" is null');
    expect(sql).toContain('"games"."status" = $');
    expect(sql).toContain('"games"."content_check_verdict" = \'passed\'');
    expect(sql).toContain('"profiles"."username" is not null');
    expect(sql).toContain('"profiles"."banned_at" is null');
    expect(sql).toMatch(/not exists \(select 1 from "content_reports" where/);
    expect(params).toEqual(expect.arrayContaining([VIEWER, 'open', 'game']));
    expect(sql).not.toContain('not in');
  });

  it("leaves out the viewer's blocked counterparties when there are any", () => {
    const { sql, params } = text([AUTHOR], 'any');

    expect(sql).toContain('"games"."author_id" not in ($');
    expect(params).toContain(AUTHOR);
  });
});

describe('countedGameCommentsSql', () => {
  it('counts only live comments whose current text passed the check, for every viewer alike', () => {
    const { sql, params } = new PgDialect().sqlToQuery(countedGameCommentsSql());

    expect(sql).toContain('"game_comments"."deleted_at" is null');
    expect(sql).toContain(`"game_comments"."content_check_verdict" = 'passed'`);
    expect(sql).toContain(
      `"game_comments"."content_check_hash" = encode(sha256(convert_to("game_comments"."body", 'UTF8')), 'hex')`
    );
    // Nothing about a viewer: no blocks, no reports, no author.
    expect(params).toEqual([]);
    expect(sql).not.toContain('content_reports');
  });
});

describe('mobileSharedGamesLocale', () => {
  it('keeps a supported locale and reads anything else as English', () => {
    expect(mobileSharedGamesLocale('ja')).toBe('ja');
    expect(mobileSharedGamesLocale('xx')).toBe('en');
    expect(mobileSharedGamesLocale(null)).toBe('en');
  });
});

describe('setMobileSharedGameLike', () => {
  beforeEach(() => {
    getLikeMeta.mockReset().mockResolvedValue({ likeCount: 3, likedByMe: false });
    toggleEntityLikeForUser.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
  });

  it('likes a game not yet liked through the toggle, which notifies its author', async () => {
    expect(await setMobileSharedGameLike(VIEWER, GAME, true)).toEqual({
      liked: true,
      likeCount: 4,
    });
    expect(getLikeMeta).toHaveBeenCalledWith('game', GAME, VIEWER);
    const target = toggleEntityLikeForUser.mock.calls[0][1];
    expect(toggleEntityLikeForUser).toHaveBeenCalledWith(
      VIEWER,
      expect.objectContaining({ id: GAME, targetType: 'game' })
    );

    getLiveGameAuthorId.mockResolvedValueOnce(AUTHOR);
    expect(await target.fetchOwner(GAME)).toEqual({ userId: AUTHOR, extra: null });
    getLiveGameAuthorId.mockResolvedValueOnce(undefined);
    expect(await target.fetchOwner(GAME)).toBeNull();
  });

  it('changes nothing when the like is already in the state asked for', async () => {
    expect(await setMobileSharedGameLike(VIEWER, GAME, false)).toEqual({
      liked: false,
      likeCount: 3,
    });
    getLikeMeta.mockResolvedValue({ likeCount: 3, likedByMe: true });
    expect(await setMobileSharedGameLike(VIEWER, GAME, true)).toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(toggleEntityLikeForUser).not.toHaveBeenCalled();
  });

  it('unlikes a liked game, passing a refusal through', async () => {
    getLikeMeta.mockResolvedValue({ likeCount: 3, likedByMe: true });
    toggleEntityLikeForUser.mockResolvedValue({ error: 'moderation.blocked' });

    expect(await setMobileSharedGameLike(VIEWER, GAME, false)).toEqual({
      error: 'moderation.blocked',
    });
  });
});
