/**
 * Shared-game reads: the by-id detail fetch and every gallery/profile/chunk
 * list projection (including the opening derivation each card carries).
 * Writes live in `./games-write`, mutation authorization in `./games-auth`.
 */
import { cache } from 'react';

import type { BlindfoldDisplaySettings } from '@blindfold-chess/features/board-display';
import type { FinalGameOutcome, Side } from '@blindfold-chess/types';
import { type SQL, and, desc, eq, inArray, sql } from 'drizzle-orm';
import 'server-only';

import type { EngineKind } from '@/lib/engines';
import { playSettingsToThumbnailDisplay } from '@/lib/games/play-settings-thumbnail';
import type { SharedGamesSortMode } from '@/lib/games/shared-sort';
import { excludeBlockedAuthors } from '@/lib/moderation/block';
import { type DetectedOpening, detectGameOpening } from '@/lib/openings/detect-game-opening';
import type { AuthorProfile } from '@/lib/users/author-profile';

import { publiclyVisible } from './games-visibility';
import { groupChunkLinkRowsByGame } from './group-chunk-link-rows';
import { db } from './index';
import { countRows } from './list-query';
import { presentableProfileJoinOn } from './profile-select';
import type { GameRecord } from './schema';
import { gameChunks, games, profiles } from './schema';

export type SharedGameDetail = {
  game: GameRecord;
  /**
   * Author profile, or null when there is no author to show: a game published
   * without an account, or one whose author has deleted their account or made
   * their profile private. All three render as `Common.anonymousUser`
   * (`ProfileVisibility` in `@/lib/users/profile-visibility` says why).
   */
  author: AuthorProfile | null;
};

/**
 * Fetch a publicly-visible shared game by id with its author's public profile
 * (for avatar + name + profile-link attribution). Returns null when the id
 * does not exist or the game is hidden / removed / soft-deleted (the privileged
 * `db` connection bypasses RLS, so visibility is filtered here). Admin / owner
 * views of non-public games are a separate path.
 */
export const getGameById = cache(async (id: string): Promise<SharedGameDetail | null> => {
  const [row] = await db
    .select({
      game: games,
      authorUsername: profiles.username,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(eq(games.id, id), publiclyVisible()))
    .limit(1);

  if (!row) return null;

  // username is NOT NULL on profiles, so its presence means the join matched a
  // live author. Null means there is nobody to attribute — either an
  // account-less game or a deleted account, which `game.authorId` tells apart.
  const author: AuthorProfile | null = row.authorUsername
    ? {
        username: row.authorUsername,
        displayName: row.authorDisplayName,
        avatarUrl: row.authorAvatarUrl,
      }
    : null;

  return { game: row.game, author };
});

/** Compact projection for gallery cards (no JSONB move/log payloads). */
export type SharedGameListItem = {
  id: string;
  title: string;
  /** Body excerpt for the card; null when the author left it blank. */
  description: string | null;
  /** Opening position rendered as the card thumbnail; null = standard start. */
  startingFen: string | null;
  createdAt: Date;
  engineKind: EngineKind;
  engineElo: number;
  result: FinalGameOutcome;
  /** Side the author played — shown with a colour icon on the card. */
  playerColor: Side;
  /**
   * Blindfold "as played" treatment for the card thumbnail, folded from the
   * game's start-of-game play-settings snapshot, or null for a legacy /
   * fully-sighted game (plain thumbnail). Lets the gallery / profile / related
   * cards preview how the game was played (ghosts / stones / single colour)
   * instead of an identical opening position. See
   * {@link playSettingsToThumbnailDisplay}.
   */
  thumbnailDisplay: BlindfoldDisplaySettings | null;
  moveCount: number;
  cleanRate: number | null;
  /**
   * Owner of the game, or null when nobody signed in to publish it. Not the
   * same as a null `author`, which also covers an owner who is deleted or
   * private.
   */
  authorId: string | null;
  /** Author profile for the card avatar; null for an account-less author. */
  author: AuthorProfile | null;
  /**
   * The deepest named opening the game played, derived from its moves against
   * the opening master; null for custom-start games or unrecognised lines. The
   * move list itself is fetched only to compute this and is not exposed here.
   */
  opening: DetectedOpening | null;
};

/** Gallery sort modes. @see {@link SharedGamesSortMode} */
export type SharedGamesSort = SharedGamesSortMode;

/**
 * Base list query shared by every gallery/profile list path: the column
 * projection for a {@link SharedGameListItem} joined to the author profile.
 * Callers chain `.where()` / `.orderBy()` / `.limit()` etc. `moves` is fetched
 * only to derive the opening in {@link mapGameRowsToListItems} and is dropped
 * before the item is returned.
 */
function gameListQuery() {
  return db
    .select({
      id: games.id,
      title: games.title,
      description: games.description,
      startingFen: games.startingFen,
      createdAt: games.createdAt,
      engineKind: games.engineKind,
      engineElo: games.engineElo,
      result: games.result,
      playerColor: games.playerColor,
      playSettings: games.playSettings,
      moveCount: games.moveCount,
      cleanRate: games.cleanRate,
      moves: games.moves,
      authorId: games.authorId,
      authorUsername: profiles.username,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId));
}

type GameListRow = Awaited<ReturnType<typeof gameListQuery>>[number];

/**
 * Map raw rows from {@link gameListQuery} into gallery items, deriving each
 * game's opening from its moves. Opening detection shares one position index
 * across the request (React.cache), and each game is only replayed through its
 * opening phase, so this stays cheap.
 */
function mapGameRowsToListItems(rows: GameListRow[]): Promise<SharedGameListItem[]> {
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      startingFen: r.startingFen,
      createdAt: r.createdAt,
      engineKind: r.engineKind,
      engineElo: r.engineElo,
      result: r.result,
      playerColor: r.playerColor,
      thumbnailDisplay: playSettingsToThumbnailDisplay(r.playSettings, r.playerColor),
      moveCount: r.moveCount,
      cleanRate: r.cleanRate,
      authorId: r.authorId,
      author: r.authorUsername
        ? {
            username: r.authorUsername,
            displayName: r.authorDisplayName,
            avatarUrl: r.authorAvatarUrl,
          }
        : null,
      opening: await detectGameOpening({ moves: r.moves, startingFen: r.startingFen }),
    }))
  );
}

/**
 * Order for a gallery {@link SharedGamesSort}:
 * - 'new' (default): newest first via the time-ordered UUIDv7 id.
 * - 'clean': highest blindfold clean-rate first (nulls last).
 * - 'strong': strongest opponent first (unified Elo).
 * Every mode tie-breaks on id desc so paging stays stable across pages.
 *
 * Exported so that a list that filters the rows differently (the app's)
 * still orders them as the web gallery does: a sort means the same in both.
 */
export function sharedGamesOrderBy(sort: SharedGamesSort): SQL[] {
  if (sort === 'clean') return [sql`${games.cleanRate} DESC NULLS LAST`, desc(games.id)];
  if (sort === 'strong') return [desc(games.engineElo), desc(games.id)];
  return [desc(games.id)];
}

/**
 * One page of publicly-listed games for the gallery, ordered per
 * {@link sharedGamesOrderBy}. Pair with {@link countSharedGames} to compute the
 * page count.
 *
 * `viewerId` names the signed-in reader, whose blocked counterparties are left
 * out of the page; omit it for the anonymous and crawler reads, which see the
 * gallery whole. The count is deliberately not narrowed the same way — see
 * {@link excludeBlockedAuthors} — so a viewer with a block gets a page a few
 * cards short of the stated total rather than a per-viewer denominator.
 *
 * `authorId` narrows the gallery to one author's games, in the same orders;
 * its count is {@link countGamesByAuthorId}.
 */
export async function listSharedGames(
  sort: SharedGamesSort = 'new',
  limit: number,
  offset: number,
  viewerId?: string,
  authorId?: string
): Promise<SharedGameListItem[]> {
  const rows = await gameListQuery()
    .where(
      and(
        publiclyVisible(),
        authorId === undefined ? undefined : eq(games.authorId, authorId),
        await excludeBlockedAuthors(games.authorId, viewerId)
      )
    )
    .orderBy(...sharedGamesOrderBy(sort))
    .limit(limit)
    .offset(offset);

  return mapGameRowsToListItems(rows);
}

/** Count the gallery's publicly-listed games (matches {@link listSharedGames}). */
export async function countSharedGames(): Promise<number> {
  return countRows(games, publiclyVisible());
}

/**
 * Publicly-visible games authored by a single registered user, newest first —
 * the data behind the Games tab on a public profile. Matches the gallery's
 * visibility rule (`public`, non-deleted) so the profile never leaks a game the
 * gallery hides. Paginated via `limit`/`offset`; tie-breaks on the time-ordered
 * UUIDv7 id so paging stays stable.
 */
export async function listGamesByAuthorId(
  authorId: string,
  limit: number,
  offset: number
): Promise<SharedGameListItem[]> {
  const rows = await gameListQuery()
    .where(and(eq(games.authorId, authorId), publiclyVisible()))
    .orderBy(desc(games.id))
    .limit(limit)
    .offset(offset);

  return mapGameRowsToListItems(rows);
}

/**
 * A {@link SharedGameListItem} plus the moves at which it links a given chunk.
 * `plies` are 0-based and sorted ascending; a game that links the chunk at
 * several moves still appears once, with one entry per move in `plies`.
 */
export type ChunkLinkedGame = SharedGameListItem & { plies: number[] };

/**
 * Publicly-visible games that link a given chunk (the reverse of the per-game
 * chunk list), newest link first, deduped to one entry per game with its linked
 * moves aggregated into `plies`. Returns the same {@link SharedGameListItem}
 * shape the gallery / profile games tab render, so the chunk page can reuse the
 * exact same `CatalogListCard`. Matches the gallery's visibility rule
 * (`public`, non-deleted).
 */
export async function listGamesLinkingChunk(
  chunkId: string,
  limit = 50
): Promise<ChunkLinkedGame[]> {
  // 1. Which public games link this chunk, and at which moves. Newest link
  //    first so the most recently-tagged games lead the list.
  const linkRows = await db
    .select({ gameId: gameChunks.gameId, ply: gameChunks.ply })
    .from(gameChunks)
    .innerJoin(games, eq(games.id, gameChunks.gameId))
    .where(and(eq(gameChunks.chunkId, chunkId), publiclyVisible()))
    .orderBy(desc(gameChunks.createdAt), desc(gameChunks.id));

  // 2. Group by game, preserving first-seen (newest-link) order; collect a
  //    sorted, de-duplicated move list per game.
  const linked = groupChunkLinkRowsByGame(linkRows, limit);
  if (linked.length === 0) return [];

  // 3. Hydrate the full card projection (incl. opening detection) for those
  //    games, then restore the newest-link order and attach the moves.
  const gameIds = linked.map((l) => l.gameId);
  const rows = await gameListQuery().where(inArray(games.id, gameIds));
  const items = await mapGameRowsToListItems(rows);
  const byId = new Map(items.map((it) => [it.id, it]));

  return linked.flatMap(({ gameId, plies }) => {
    const item = byId.get(gameId);
    return item ? [{ ...item, plies }] : [];
  });
}

/** Count an author's publicly-visible games (matches {@link listGamesByAuthorId}). */
export async function countGamesByAuthorId(authorId: string): Promise<number> {
  return countRows(games, and(eq(games.authorId, authorId), publiclyVisible()));
}

/**
 * Author id of a game anyone may see ({@link publiclyVisible}: not deleted and
 * `status = 'public'`). `null` for an account-less (anonymous) game;
 * `undefined` if the game is missing, deleted or not public.
 *
 * The gate for commenting: a comment is written against a game id the client
 * supplies, and the shared-game page — the only place comments are shown —
 * serves public games only, so anything else would store a comment nobody can
 * reach on a game its viewer was never shown.
 */
export async function getPublicGameAuthorId(gameId: string): Promise<string | null | undefined> {
  const [row] = await db
    .select({ authorId: games.authorId })
    .from(games)
    .where(and(eq(games.id, gameId), publiclyVisible()))
    .limit(1);
  return row ? row.authorId : undefined;
}

/**
 * Author id of a live (non-deleted) game. `null` for an account-less
 * (anonymous) game; `undefined` if the game is missing or deleted.
 */
export async function getLiveGameAuthorId(gameId: string): Promise<string | null | undefined> {
  const [row] = await db
    .select({ authorId: games.authorId, deletedAt: games.deletedAt })
    .from(games)
    .where(eq(games.id, gameId))
    .limit(1);
  if (!row || row.deletedAt !== null) return undefined;
  return row.authorId;
}
