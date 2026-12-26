/**
 * Shared Games for the App (アプリ向け公開対局) — the published games as the
 * app is sent them: the list (`GET /api/mobile/v1/games/shared`), the
 * viewer's own (`…/shared/mine`), those they liked (`…/shared/liked`), one member's
 * (`GET /api/mobile/v1/members/[username]/games`), one game (`…/shared/[id]`)
 * and its like (`…/shared/[id]/like`).
 *
 * @description
 * Another place the app shows members' content, and so under the rules every
 * such place keeps: it is never open signed out (the routes), it applies the
 * viewer's blocks, and each game it shows names an author the viewer can
 * report and block from the row. The app stores accept content other users
 * wrote only when something filters it (the table in
 * `docs/moderation-runbook.md`, "What the mobile app shows of other
 * members"), so another member's game is sent only when all of these hold:
 *
 * - **(a) Its current title and description passed the text check**
 *   (`gameTextPassedSql`: the verdict `passed`, recorded for the very text
 *   the row now holds). A game never checked, flagged, or edited since its
 *   check is not sent until the periodic check passes it.
 * - **(b) Its author can be named**: an account, a public profile with a
 *   username, and no suspension. A game published without an account has no
 *   author the viewer could block, so it is not sent rather than sent
 *   anonymous, as for a comment under an announcement; a suspension is how a
 *   moderator takes a member's games out of the app at once.
 * - **(c) The viewer and the author are not in a block relationship**,
 *   either way.
 * - **(d) The viewer has no open report on it**: a game the viewer reported
 *   stays hidden from them until a moderator resolves the report.
 *
 * The viewer's own game is exempt from (a) on its own list (`mine`), on their
 * own profile and on its own page, with `self: true` and `checked` the real verdict: hiding it while
 * the check is pending would make a game the member just published look as
 * if it vanished. The shared list keeps (a) for the viewer's own game too,
 * because that list is the one place the app shows it beside other members'
 * games, which only pass once checked.
 *
 * @design Filtered in SQL, and again on the row
 * These rules are the `WHERE` of every read here ({@link
 * shownToViewerSql}), so a page of the list is a page of games the viewer may
 * see and paging stays exact. Each row also carries the facts the rules read,
 * and {@link toMobileSharedGameSummary} refuses one that breaks a rule, so a
 * query change that loosens the `WHERE` cannot put a game on the wire.
 *
 * @design Built field by field from an allow-list
 * The row holds more than the app may show (the stored avatar, the moves
 * the opening is derived from, the verdict columns), and the summary picks
 * each field, so nothing reaches the wire by being spread. The list never carries the moves or the play records
 * (JSONB that grows with the game); only one game's page does.
 *
 * @design No count of the list
 * One more row than a page is read, and its presence is `hasMore`. A total
 * would have to be counted per viewer (their blocks and reports change it),
 * which the web gallery deliberately does not do (`listSharedGames`), and the
 * app needs only whether to offer the next page.
 *
 * @design A failed read of the viewer's blocks is thrown, not degraded
 * An answer that could not apply them would show the viewer a member they
 * blocked.
 */
import { getTranslations } from 'next-intl/server';

import { DEFAULT_LOCALE } from '@/config';
import type { PlayerResult } from '@blindfold-chess/features/ai-game';
import { replayMoves } from '@blindfold-chess/features/chess-core';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type {
  MobileFeedSharedGame,
  MobileLikeState,
  MobileSharedGameDetail,
  MobileSharedGameSummary,
  MobileSharedGamesPage,
  MobileSharedGamesSort,
} from '@blindfold-chess/features/mobile-api';
import type { Side } from '@blindfold-chess/types';
import { type SQL, and, count, desc, eq, exists, inArray, isNull, not, or, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { getLiveGameAuthorId, sharedGamesOrderBy } from '@/lib/db/games-read';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { toggleEntityLikeForUser } from '@/lib/db/like-actions';
import type { ToggleLikeResult } from '@/lib/db/like-actions';
import { GAME_LIKE_TARGET, getLikeMeta, getLikeMetaMap } from '@/lib/db/like-queries';
import { checkedAvatarUrlOrNull, presentableProfileJoinOn } from '@/lib/db/profile-select';
import {
  gameChunks,
  gameCommentTextPassedSql,
  gameComments,
  gameTextPassedSql,
  games,
  likes,
  profiles,
} from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { detectGameOpening } from '@/lib/openings/detect-game-opening';
import { UUID_RE } from '@/lib/validations/uuid';

import { getOpeningDisplayName } from '@/app/[locale]/(public)/topics/openings/_lib/get-opening-display-name';

import { isNameableMember, nameableMemberSql } from './nameable-member';
import { toMobilePlayer } from './player';
import { viewerLikeSql } from './viewer-like';
import { viewerOpenReportSql } from './viewer-open-report';

/** Games per page of the list and of `mine`. */
export const MOBILE_SHARED_GAMES_PER_PAGE = 20;

/** The `?locale=` the app sent, or the default (`en`) for a missing or unknown one. */
export function mobileSharedGamesLocale(value: string | null): string {
  return value !== null && isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

/**
 * Which of the viewer's own games a read shows: `'checked'` only those whose
 * text passed (the shared list), `'any'` checked or not (`mine`, the viewer's
 * own profile and a game's page). Another member's game always needs its text passed.
 */
export type OwnGames = 'checked' | 'any';

/** One game as a list query hands it back, before the viewer is applied. */
export type SharedGameSummaryRow = {
  id: string;
  title: string;
  description: string | null;
  createdAt: Date;
  playerColor: Side;
  result: PlayerResult;
  engineKind: string;
  engineElo: number;
  moveCount: number;
  setupPlies: number | null;
  cleanRate: number | null;
  /** `null` for a game published without an account. */
  authorId: string | null;
  /** `null` when the author's profile is private or deleted, or there is none. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The author's account is suspended. */
  banned: boolean;
  /** The text check passed the current title and description. */
  textPassed: boolean;
  /** The viewer has an open report on this game. */
  reportedByViewer: boolean;
};

/** A game's page as its query hands it back: the summary row and the record. */
export type SharedGameDetailRow = SharedGameSummaryRow & {
  moves: string[];
  startingFen: string | null;
  operationLogs: unknown[] | null;
  operationTotals: unknown;
  playSettings: unknown;
  playSettingsLog: unknown[] | null;
};

/** What a summary carries that the game row does not: the derived and the counted. */
export type SharedGameExtras = {
  openingName: string | null;
  likeCount: number;
  liked: boolean;
  /** See {@link countedGameCommentsSql}. */
  commentCount: number;
};

/**
 * Whether `row` may be shown to `viewerId` by the module TSDoc's rules,
 * the same rules {@link shownToViewerSql} applies in SQL.
 */
export function isSharedGameShownTo(
  row: SharedGameSummaryRow,
  viewerId: string,
  blockedIds: readonly string[],
  ownGames: OwnGames
): boolean {
  if (row.reportedByViewer) return false;
  if (row.authorId === viewerId) return ownGames === 'any' || row.textPassed;
  return row.textPassed && isNameableMember({ ...row, userId: row.authorId }, new Set(blockedIds));
}

/**
 * The summary the app is sent for `row`, or `undefined` when `viewerId` may
 * not be shown it. `extras.openingName` is already in the app's language:
 * the opening names' translations exist only on the web, and a copy in the
 * app would fall behind them, so the server translates (`?locale=`).
 *
 * The viewer's own game has no `author` (the app names the viewer from the
 * account it holds) and `checked` its real verdict; another member's game is
 * only ever sent checked.
 */
export function toMobileSharedGameSummary(
  row: SharedGameSummaryRow,
  viewerId: string,
  blockedIds: readonly string[],
  ownGames: OwnGames,
  extras: SharedGameExtras
): MobileSharedGameSummary | undefined {
  if (!isSharedGameShownTo(row, viewerId, blockedIds, ownGames)) return undefined;
  const self = row.authorId === viewerId;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    playerColor: row.playerColor,
    result: row.result,
    engineKind: row.engineKind,
    engineElo: row.engineElo,
    moveCount: row.moveCount,
    setupPlies: row.setupPlies,
    cleanRate: row.cleanRate,
    openingName: extras.openingName,
    likeCount: extras.likeCount,
    liked: extras.liked,
    commentCount: extras.commentCount,
    author: self ? null : toMobilePlayer({ ...row, userId: row.authorId }),
    self,
    checked: row.textPassed,
  };
}

/**
 * A game's page for `viewerId`, or `undefined` when it may not be shown.
 * The play records go as stored: the app validates each where it reads it.
 */
export function toMobileSharedGameDetail(
  row: SharedGameDetailRow,
  viewerId: string,
  blockedIds: readonly string[],
  extras: SharedGameExtras
): MobileSharedGameDetail | undefined {
  const summary = toMobileSharedGameSummary(row, viewerId, blockedIds, 'any', extras);
  if (!summary) return undefined;
  return {
    ...summary,
    moves: row.moves,
    startingFen: row.startingFen,
    operationLogs: row.operationLogs,
    operationTotals: row.operationTotals ?? null,
    playSettings: row.playSettings ?? null,
    playSettingsLog: row.playSettingsLog,
  };
}

/**
 * The `WHERE` of every read here: a live public game that `viewerId` may be
 * shown by the module TSDoc's rules. Needs `profiles` left-joined on
 * {@link presentableProfileJoinOn}, so that a private or deleted profile
 * joins as no profile and fails `namedOtherAuthor` through its missing
 * username.
 */
export function shownToViewerSql(
  viewerId: string,
  blockedIds: readonly string[],
  ownGames: OwnGames
): SQL {
  const own = eq(games.authorId, viewerId);
  const namedOtherAuthor = nameableMemberSql(games.authorId, blockedIds);
  const shown =
    ownGames === 'any'
      ? or(own, and(gameTextPassedSql(), namedOtherAuthor))
      : and(gameTextPassedSql(), or(own, namedOtherAuthor));
  return and(publiclyVisible(), not(viewerOpenReportSql(viewerId, 'game', games.id)), shown) as SQL;
}

/** The columns of a {@link SharedGameSummaryRow}, plus what the opening is derived from. */
function summaryColumns(viewerId: string) {
  return {
    id: games.id,
    title: games.title,
    description: games.description,
    createdAt: games.createdAt,
    playerColor: games.playerColor,
    result: games.result,
    engineKind: games.engineKind,
    engineElo: games.engineElo,
    moveCount: games.moveCount,
    setupPlies: games.setupPlies,
    cleanRate: games.cleanRate,
    authorId: games.authorId,
    username: profiles.username,
    displayName: profiles.displayName,
    checkedAvatarUrl: checkedAvatarUrlOrNull(),
    bannedAt: profiles.bannedAt,
    textPassed: gameTextPassedSql(),
    reportedByViewer: viewerOpenReportSql(viewerId, 'game', games.id),
    moves: games.moves,
    startingFen: games.startingFen,
  };
}

type SummaryQueryRow = {
  id: string;
  title: string;
  description: string | null;
  createdAt: Date;
  playerColor: Side;
  result: PlayerResult;
  engineKind: string;
  engineElo: number;
  moveCount: number;
  setupPlies: number | null;
  cleanRate: number | null;
  authorId: string | null;
  username: string | null;
  displayName: string | null;
  checkedAvatarUrl: string | null;
  bannedAt: Date | null;
  textPassed: boolean | null;
  reportedByViewer: unknown;
};

function toSummaryRow(row: SummaryQueryRow): SharedGameSummaryRow {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    createdAt: row.createdAt,
    playerColor: row.playerColor,
    result: row.result,
    engineKind: row.engineKind,
    engineElo: row.engineElo,
    moveCount: row.moveCount,
    setupPlies: row.setupPlies,
    cleanRate: row.cleanRate,
    authorId: row.authorId,
    username: row.username,
    displayName: row.displayName,
    checkedAvatarUrl: row.checkedAvatarUrl,
    banned: row.bannedAt !== null,
    // SQL NULL (no verdict yet) is not a pass.
    textPassed: row.textPassed === true,
    reportedByViewer: row.reportedByViewer === true,
  };
}

/**
 * SQL: the comments a game's `commentCount` counts. Counted once for
 * everyone, not per viewer: the web does not count per viewer either, and
 * doing so would mean
 * applying each viewer's blocks and reports to every game of a page. So the
 * number can differ from the comments the viewer is sent: it includes those
 * of a member in a block relationship with the viewer and replies under a
 * deleted comment, and leaves out the viewer's own comments still waiting
 * for the check.
 */
export function countedGameCommentsSql(): SQL {
  return and(isNull(gameComments.deletedAt), gameCommentTextPassedSql()) as SQL;
}

/** Each game's {@link countedGameCommentsSql} count; a game with none is absent from the map. */
async function countGameComments(gameIds: readonly string[]): Promise<Map<string, number>> {
  if (gameIds.length === 0) return new Map();
  const rows = await db
    .select({ gameId: gameComments.gameId, count: count() })
    .from(gameComments)
    .where(and(inArray(gameComments.gameId, [...gameIds]), countedGameCommentsSql()))
    .groupBy(gameComments.gameId);
  return new Map(rows.map((row) => [row.gameId, row.count]));
}

/** The display name of the opening `game` reaches, or null when none is detected. */
async function openingNameFor(
  game: { moves: string[]; startingFen: string | null },
  nameT: (key: never) => string
): Promise<string | null> {
  const opening = await detectGameOpening(game);
  return opening ? getOpeningDisplayName(nameT, opening.slug, opening.name) : null;
}

/** A list query's row with what the opening is derived from. */
type ListQueryRow = SummaryQueryRow & { moves: string[]; startingFen: string | null };

/** The summaries the app is sent from `rows`, with their openings, likes and comment counts. */
async function toSummaries(
  rows: readonly ListQueryRow[],
  viewerId: string,
  blockedIds: readonly string[],
  ownGames: OwnGames,
  locale: string
): Promise<MobileSharedGameSummary[]> {
  const ids = rows.map((row) => row.id);
  const [nameT, likeMeta, commentCounts] = await Promise.all([
    getTranslations({ locale, namespace: 'topics.openings.names' }),
    getLikeMetaMap(GAME_LIKE_TARGET, ids, viewerId),
    countGameComments(ids),
  ]);
  const summaries = await Promise.all(
    rows.map(async (row) => {
      const meta = likeMeta.get(row.id);
      return toMobileSharedGameSummary(toSummaryRow(row), viewerId, blockedIds, ownGames, {
        openingName: await openingNameFor(row, nameT as (key: never) => string),
        likeCount: meta?.likeCount ?? 0,
        liked: meta?.likedByMe ?? false,
        commentCount: commentCounts.get(row.id) ?? 0,
      });
    })
  );
  return summaries.filter((game): game is MobileSharedGameSummary => game !== undefined);
}

/** The page the app is sent from `rows`, read one past the page size. */
async function toPage(
  rows: readonly ListQueryRow[],
  page: number,
  viewerId: string,
  blockedIds: readonly string[],
  ownGames: OwnGames,
  locale: string
): Promise<MobileSharedGamesPage> {
  const pageRows = rows.slice(0, MOBILE_SHARED_GAMES_PER_PAGE);
  return {
    games: await toSummaries(pageRows, viewerId, blockedIds, ownGames, locale),
    page,
    hasMore: rows.length > MOBILE_SHARED_GAMES_PER_PAGE,
  };
}

/**
 * Reads one page of the games `viewerId` may be shown, newest or best first by
 * `orderBy`. `where` narrows it further, to one author's games or to those the
 * viewer liked.
 */
async function readPage(
  viewerId: string,
  {
    ownGames,
    where,
    orderBy,
    page,
    locale,
  }: { ownGames: OwnGames; where?: SQL; orderBy: SQL[]; page: number; locale: string }
): Promise<MobileSharedGamesPage> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const rows = await db
    .select(summaryColumns(viewerId))
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(where, shownToViewerSql(viewerId, blockedIds, ownGames)))
    .orderBy(...orderBy)
    .limit(MOBILE_SHARED_GAMES_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_SHARED_GAMES_PER_PAGE);
  return toPage(rows, page, viewerId, blockedIds, ownGames, locale);
}

/**
 * One page of the shared list for `viewerId`, in the web gallery's order for
 * `sort`. A page past the end is empty, `hasMore` false.
 */
export async function listMobileSharedGames(
  viewerId: string,
  options: { sort: MobileSharedGamesSort; page: number; locale: string }
): Promise<MobileSharedGamesPage> {
  return readPage(viewerId, {
    ownGames: 'checked',
    orderBy: sharedGamesOrderBy(options.sort),
    page: options.page,
    locale: options.locale,
  });
}

/** The position after the last of `moves`, or `undefined` when one of them cannot be played. */
export function finalFenOf(game: {
  moves: string[];
  startingFen: string | null;
}): string | undefined {
  try {
    const positions = replayMoves(game.moves, game.startingFen ?? undefined);
    // The replay stops at the first illegal move, and where it stopped is not
    // where the game ended.
    return positions.length === game.moves.length + 1 ? positions.at(-1)?.fen : undefined;
  } catch {
    // An invalid starting position.
    return undefined;
  }
}

/**
 * The games of `ids` that `viewerId` may be shown beside other members'
 * content, by id: the shared list's rules, so the viewer's own game too only
 * once checked. An id the viewer may not be shown is absent from the map.
 *
 * Each comes with its final position, which the timeline draws. The lists of
 * games draw no board, so they do not pay for replaying every game of a page.
 *
 * `blockedIds` is the caller's own read of the viewer's blocks, so that every
 * part of the answer it builds applies the same ones.
 */
export async function readMobileSharedGamesByIds(
  viewerId: string,
  ids: readonly string[],
  { blockedIds, locale }: { blockedIds: readonly string[]; locale: string }
): Promise<ReadonlyMap<string, MobileFeedSharedGame>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select(summaryColumns(viewerId))
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(inArray(games.id, [...ids]), shownToViewerSql(viewerId, blockedIds, 'checked')));
  const summaries = await toSummaries(rows, viewerId, blockedIds, 'checked', locale);
  const rowsById = new Map(rows.map((row) => [row.id, row]));
  return new Map(
    summaries.map((game) => {
      const row = rowsById.get(game.id);
      const finalFen = row && finalFenOf(row);
      return [game.id, finalFen === undefined ? game : { ...game, finalFen }];
    })
  );
}

/**
 * One page of the viewer's own published games, newest first, checked or
 * not: what the member has published, as they see it while others may not
 * yet.
 */
export async function listOwnMobileSharedGames(
  viewerId: string,
  options: { page: number; locale: string }
): Promise<MobileSharedGamesPage> {
  return readPage(viewerId, {
    ownGames: 'any',
    where: eq(games.authorId, viewerId),
    orderBy: [desc(games.id)],
    ...options,
  });
}

/**
 * One page of the games the viewer liked, the latest like first. The rules are
 * those of a game's page, so every row opens: a game the viewer may no longer
 * be shown (withdrawn, reported by them, its author blocked) leaves the list
 * though the like stays.
 */
export async function listLikedMobileSharedGames(
  viewerId: string,
  options: { page: number; locale: string }
): Promise<MobileSharedGamesPage> {
  const like = viewerLikeSql(viewerId, GAME_LIKE_TARGET, games.id);
  const likedAt = db.select({ at: likes.createdAt }).from(likes).where(like);
  return readPage(viewerId, {
    ownGames: 'any',
    where: exists(likedAt),
    orderBy: [sql`(${likedAt}) desc`, desc(games.id)],
    ...options,
  });
}

/** When the viewer made the latest like {@link listLikedMobileSharedGames} shows. */
export async function latestLikedSharedGameAt(viewerId: string): Promise<Date | undefined> {
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({ at: likes.createdAt })
    .from(likes)
    .innerJoin(games, viewerLikeSql(viewerId, GAME_LIKE_TARGET, games.id))
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(shownToViewerSql(viewerId, blockedIds, 'any'))
    .orderBy(desc(likes.createdAt))
    .limit(1);
  return row?.at;
}

/**
 * One page of the games `authorId` published, newest first, as their profile
 * lists them to `viewerId`. The caller has already decided that the viewer may
 * be shown the member (`findMobileMemberId`).
 *
 * The rules are the shared list's with "by this author" added, so a profile
 * shows no title or description the list would not. The web profile's own
 * query (`listGamesByAuthorId`) is not used: it applies neither the text
 * check nor the viewer's reports, and the app shows no unchecked content of
 * another member. On the viewer's own profile their games are there checked
 * or not, as in {@link listOwnMobileSharedGames}.
 */
export async function listMobileSharedGamesByAuthor(
  viewerId: string,
  authorId: string,
  options: { page: number; locale: string }
): Promise<MobileSharedGamesPage> {
  return readPage(viewerId, {
    ownGames: authorId === viewerId ? 'any' : 'checked',
    where: eq(games.authorId, authorId),
    orderBy: [desc(games.id)],
    ...options,
  });
}

/**
 * The first page of the published games linked to the chunk `chunkId` at one
 * of their moves, newest game first, for the chunk's page. The rules are the
 * shared list's with "links this chunk" added (the viewer's own game too only
 * once checked: here it stands beside other members'), so the chunk's page
 * shows no game the list would not.
 */
export async function listMobileSharedGamesLinkingChunk(
  viewerId: string,
  chunkId: string,
  locale: string
): Promise<MobileSharedGameSummary[]> {
  const linked = db
    .select({ one: sql`1` })
    .from(gameChunks)
    .where(and(eq(gameChunks.gameId, games.id), eq(gameChunks.chunkId, chunkId)));
  const { games: linkedGames } = await readPage(viewerId, {
    ownGames: 'checked',
    where: exists(linked),
    orderBy: [desc(games.id)],
    page: 1,
    locale,
  });
  return linkedGames;
}

/**
 * The game `id`'s page for `viewerId`, or `undefined` for every game the
 * viewer may not be shown, whatever the reason, so the answer never tells a
 * viewer that a member blocked them.
 */
export async function getMobileSharedGame(
  viewerId: string,
  id: string,
  locale: string
): Promise<MobileSharedGameDetail | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  const blockedIds = await getBlockedUserIds(viewerId);
  const [row] = await db
    .select({
      ...summaryColumns(viewerId),
      operationLogs: games.operationLogs,
      operationTotals: games.operationTotals,
      playSettings: games.playSettings,
      playSettingsLog: games.playSettingsLog,
    })
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(eq(games.id, id), shownToViewerSql(viewerId, blockedIds, 'any')))
    .limit(1);
  if (!row) return undefined;

  const [nameT, likeMeta, commentCounts] = await Promise.all([
    getTranslations({ locale, namespace: 'topics.openings.names' }),
    getLikeMeta(GAME_LIKE_TARGET, row.id, viewerId),
    countGameComments([row.id]),
  ]);
  return toMobileSharedGameDetail(
    {
      ...toSummaryRow(row),
      moves: row.moves,
      startingFen: row.startingFen,
      operationLogs: row.operationLogs,
      operationTotals: row.operationTotals,
      playSettings: row.playSettings,
      playSettingsLog: row.playSettingsLog,
    },
    viewerId,
    blockedIds,
    {
      openingName: await openingNameFor(row, nameT as (key: never) => string),
      likeCount: likeMeta.likeCount,
      liked: likeMeta.likedByMe,
      commentCount: commentCounts.get(row.id) ?? 0,
    }
  );
}

/**
 * Whether `viewerId` may be shown the game `id` (the rules of its page). A
 * like is taken only on such a game, so the like route cannot be used to
 * find out that a hidden game exists, or to like one the app never showed.
 */
export async function isMobileSharedGameShown(
  viewerId: string,
  id: string,
  alreadyReadBlockedIds?: readonly string[]
): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const blockedIds = alreadyReadBlockedIds ?? (await getBlockedUserIds(viewerId));
  const rows = await db
    .select({ id: games.id })
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(eq(games.id, id), shownToViewerSql(viewerId, blockedIds, 'any')))
    .limit(1);
  return rows.length > 0;
}

/**
 * Sets the member's like on the game `id` to `liked` and answers the result.
 * Asking for the state the like is already in changes nothing, so a retried
 * request cannot undo itself. A fresh like goes through the web's toggle, so
 * it notifies the author as a like on the web does.
 *
 * The caller has authenticated the member, checked their profile and that
 * the game is one they may be shown ({@link isMobileSharedGameShown}).
 */
export async function setMobileSharedGameLike(
  userId: string,
  id: string,
  liked: boolean
): Promise<MobileLikeState | { error: string }> {
  const current = await getLikeMeta(GAME_LIKE_TARGET, id, userId);
  const alreadyInState = current.likedByMe === liked;
  if (alreadyInState) {
    return { liked: current.likedByMe, likeCount: current.likeCount };
  }
  const result: ToggleLikeResult = await toggleEntityLikeForUser(userId, {
    id,
    fieldName: 'gameId',
    targetType: GAME_LIKE_TARGET,
    fetchOwner: async (gameId) => {
      const authorId = await getLiveGameAuthorId(gameId);
      return authorId === undefined ? null : { userId: authorId, extra: null };
    },
    notificationMeta: () => ({}),
  });
  return result;
}
