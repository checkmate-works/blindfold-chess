import type { SavedGame } from "./game-history";

/**
 * The orders the full list of saved games can be shown in, the web's
 * `/games` sort reduced to the two keys, each newest first: the game played
 * most recently (`lastPlayed`, the default and the order the games are
 * stored in), or the game started most recently (`created`).
 *
 * The web also offers each key oldest first. Left out here: with at most
 * `MAX_SAVED_GAMES` games on the device, the oldest is a short scroll away,
 * and two choices fit one `SegmentedControl` row at any width.
 */
export const SAVED_GAME_SORTS = ["lastPlayed", "created"] as const;
export type SavedGameSort = (typeof SAVED_GAME_SORTS)[number];

/**
 * A version 7 UUID: its first 48 bits are the Unix time in milliseconds it
 * was made at. Other versions (the app's `Crypto.randomUUID()` makes
 * version 4) are random throughout and say nothing about time.
 */
const UUID_V7 =
  /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * When `game` was started, as far as the device can tell, in milliseconds,
 * or `undefined` when nothing says.
 *
 * @description
 * A saved game records no start time: `finishedAt` is its last save. So the
 * start is read from the id when the id carries one (a version 7 UUID), and
 * otherwise falls back to the last save, which is the latest the game can
 * have started. With the version 4 ids the app makes today every game takes
 * the fallback, and "created" then orders as "last played" does; an id that
 * carries its time, or a start time kept on the game, is what would set the
 * two apart.
 */
export function createdAtOf(game: SavedGame): number | undefined {
  const v7 = UUID_V7.exec(game.id);
  if (v7) return Number.parseInt(`${v7[1]}${v7[2]}`, 16);
  const saved = Date.parse(game.finishedAt);
  return Number.isNaN(saved) ? undefined : saved;
}

/**
 * `games` in the order `sort` names. `lastPlayed` is the stored order
 * itself, which every save keeps newest first, so it is returned as is.
 * `created` puts the latest start first; games whose start cannot be told
 * go last, and games that tie keep their stored order (the sort is stable),
 * so the list never reshuffles between two reads of the same games.
 */
export function sortSavedGames(
  games: readonly SavedGame[],
  sort: SavedGameSort,
): readonly SavedGame[] {
  if (sort === "lastPlayed") return games;
  return games
    .map((game) => ({ game, createdAt: createdAtOf(game) }))
    .sort((a, b) => {
      if (a.createdAt === b.createdAt) return 0;
      if (a.createdAt === undefined) return 1;
      if (b.createdAt === undefined) return -1;
      return b.createdAt - a.createdAt;
    })
    .map(({ game }) => game);
}
