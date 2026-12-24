import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  type GamePlaySettings,
  isMoveOperationLog,
  isOperationTotals,
  type MoveOperationLog,
  normalizePlaySettings,
  normalizePlaySettingsLog,
  type OperationTotals,
  type PlaySettingsChangeEntry,
} from "@blindfold-chess/features/game-record";
import {
  PLAYER_RESULTS,
  type PlayerResult,
} from "@blindfold-chess/features/ai-game";
import { isSide } from "@blindfold-chess/features/common";
import type { Side } from "@blindfold-chess/types";
import { createListeners } from "../../lib/listeners";

/**
 * One game against the engine, as kept on the device. It is written after
 * every move, so a game that was left (or lost with the app) is still here
 * to pick up; `result` tells a finished game from one in progress.
 */
export type SavedGame = {
  id: string;
  /**
   * ISO timestamp of the last save: the game's end once it has a `result`,
   * the last move played until then. The name predates unfinished games
   * being saved and is kept so stored games still read.
   */
  finishedAt: string;
  /**
   * ISO timestamp of when the game was started: stamped on the game's first
   * save and never changed after (the store keeps it, not every writer).
   * Absent on games saved before it was kept, and never filled in for them
   * afterwards, since their start is not known; the "created" order then
   * uses their last save (`finishedAt`) instead.
   */
  createdAt?: string;
  playerColor: Side;
  skillLevel: number;
  /** Absent while the game is in progress. */
  result?: PlayerResult;
  /** SAN moves from the start position (or `startingFen`). */
  moves: string[];
  startingFen?: string;
  /**
   * How many leading `moves` were on the board before the game began (an
   * opening's line, a PGN's moves) rather than played in it: a whole number
   * from 1 up to `moves.length`, absent when there were none. The player
   * played none of them, so `operationLogs` holds no log for them, and the
   * review places each log on the move after them. Whether the game has
   * been played at all (`playedPlies`), undo, and the 1kyu / 1dan grading
   * (a rank asks for the standard start with nothing set up) all read it,
   * and a publication sends it with the game.
   */
  setupPlies?: number;
  /** One log per player move; absent on games saved before it was kept. */
  operationLogs?: MoveOperationLog[];
  /**
   * The preferences the game is played under, to resume it as it was left.
   * Stored as written and validated where it is read.
   */
  gamePrefs?: Record<string, unknown>;
  /**
   * The display settings the game started under, taken once when it began
   * and kept as they were through every resume: what the 1kyu / 1dan
   * requirements grade (`buildRankEvidence`). Absent on games saved before
   * it was kept, which can then never count toward a rank.
   */
  playSettings?: GamePlaySettings;
  /** Every mid-game change of those settings, in order. */
  playSettingsLog?: PlaySettingsChangeEntry[];
  /**
   * The game's lifetime peek / undo / invalid-move counters, which undo
   * cannot shrink, so that resuming cannot reset them either.
   */
  operationTotals?: OperationTotals;
  /**
   * The shared game this game was published as (`POST /games/shared`'s
   * `id`), until it is withdrawn: what tells a published game from one that
   * can still be published, and what its edit and withdrawal name.
   *
   * Kept on the game rather than in a store of its own (the web keeps its
   * published ids apart, in `shared-game-store`) because the game exists
   * only on this device and the server never learns its local id, so only
   * the game can say it was published; a separate store would have to be
   * kept in step with every deletion and restore of a game.
   */
  sharedGameId?: string;
};

/** A saved game that can still be played on. */
export function isInProgress(game: SavedGame): boolean {
  return game.result === undefined;
}

/** How many of the saved games can still be played on. */
export function countInProgress(games: readonly SavedGame[]): number {
  return games.filter(isInProgress).length;
}

/**
 * Games kept on the device. Reaching it stops new games rather than
 * dropping the oldest: a game in progress may be the oldest, and losing it
 * without a word is worse than asking for a deletion. Games already over it
 * (written while the cap was 50 and dropped the oldest) are all kept; only
 * a new one waits for the count to fall below it. A deleted game that Undo
 * brings back is not a new one, and may take the count over it again.
 */
export const MAX_SAVED_GAMES = 10;

/**
 * Thrown by {@link withGameAdded} (and so rejected by `saveGame`) for a new
 * game while the device already keeps {@link MAX_SAVED_GAMES}. The setup
 * screen does not start one then, so this is the backstop for a game
 * started anyway, which the session reports as not saved.
 */
export class GameLimitReachedError extends Error {
  constructor() {
    super(`At most ${MAX_SAVED_GAMES} games are kept on the device`);
    this.name = "GameLimitReachedError";
  }
}

/** Whether a new game can be started beside the saved `games`. */
export function hasRoomForNewGame(games: readonly SavedGame[]): boolean {
  return games.length < MAX_SAVED_GAMES;
}

const STORAGE_KEY = "AI_GAME_HISTORY";

function isSavedGame(value: unknown): value is SavedGame {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.finishedAt === "string" &&
    isSide(v.playerColor) &&
    typeof v.skillLevel === "number" &&
    (v.result === undefined ||
      (PLAYER_RESULTS as readonly unknown[]).includes(v.result)) &&
    Array.isArray(v.moves) &&
    v.moves.every((m) => typeof m === "string") &&
    (v.startingFen === undefined || typeof v.startingFen === "string") &&
    (v.operationLogs === undefined ||
      (Array.isArray(v.operationLogs) &&
        v.operationLogs.every(isMoveOperationLog))) &&
    (v.gamePrefs === undefined ||
      (typeof v.gamePrefs === "object" && v.gamePrefs !== null))
  );
}

/**
 * A change log of any length: an entry made at a later move and then taken
 * back by an undo is anchored past the game's current length and must be
 * kept, so the log is not bounded by the moves here.
 */
const UNBOUNDED_MOVE_COUNT = Number.MAX_SAFE_INTEGER;

/**
 * Checks the rank record of a stored game (`playSettings`,
 * `playSettingsLog`, `operationTotals`) without ever dropping the game for
 * it: a game is the player's and stays playable whatever its record holds.
 *
 * Fail-closed for the rank instead: when any of the three is there but not
 * readable, the start snapshot is dropped, which leaves the game unable to
 * count toward a rank (`buildRankEvidence`). Keeping the snapshot while
 * dropping an unreadable log or totals would make a game whose board was
 * revealed, or whose peeks went uncounted, look as blind as it began.
 */
function withCheckedRankRecord(game: SavedGame): SavedGame {
  const {
    playSettings: rawSettings,
    playSettingsLog: rawLog,
    operationTotals: rawTotals,
    ...rest
  } = game as SavedGame & Record<string, unknown>;
  const playSettings =
    rawSettings === undefined ? undefined : normalizePlaySettings(rawSettings);
  // `normalizePlaySettingsLog` skips the entries it cannot read, so a log
  // that comes back shorter held some.
  const playSettingsLog = Array.isArray(rawLog)
    ? (normalizePlaySettingsLog(rawLog, UNBOUNDED_MOVE_COUNT) ?? [])
    : undefined;
  const logReadable =
    rawLog === undefined ||
    playSettingsLog?.length === (rawLog as unknown[]).length;
  const totalsReadable =
    rawTotals === undefined || isOperationTotals(rawTotals);

  return {
    ...rest,
    ...(playSettings && logReadable && totalsReadable ? { playSettings } : {}),
    ...(logReadable && playSettingsLog && playSettingsLog.length > 0
      ? { playSettingsLog }
      : {}),
    ...(totalsReadable && rawTotals !== undefined
      ? { operationTotals: rawTotals as OperationTotals }
      : {}),
  };
}

/**
 * Drops a `sharedGameId` that is not a non-empty string, keeping the game:
 * a game is the player's whatever its publication record holds, and one
 * whose record cannot be read is offered for publishing again rather than
 * lost.
 */
function withCheckedSharedGameId(game: SavedGame): SavedGame {
  const { sharedGameId, ...rest } = game as SavedGame & {
    sharedGameId?: unknown;
  };
  return typeof sharedGameId === "string" && sharedGameId !== ""
    ? { ...rest, sharedGameId }
    : rest;
}

/**
 * Drops a `createdAt` that is not a string, keeping the game: an unreadable
 * start time only costs the game its place in the "created" order, which
 * then falls back to its last save.
 */
function withCheckedCreatedAt(game: SavedGame): SavedGame {
  const { createdAt, ...rest } = game as SavedGame & { createdAt?: unknown };
  return typeof createdAt === "string" ? { ...rest, createdAt } : rest;
}

/**
 * Drops a `setupPlies` that is not a whole number from 1 to the game's move
 * count, keeping the game: the moves are what is played on, and a count that
 * cannot be read only costs the review its alignment of the per-move logs.
 */
function withCheckedSetupPlies(game: SavedGame): SavedGame {
  const { setupPlies, ...rest } = game as SavedGame & { setupPlies?: unknown };
  return typeof setupPlies === "number" &&
    Number.isInteger(setupPlies) &&
    setupPlies >= 1 &&
    setupPlies <= game.moves.length
    ? { ...rest, setupPlies }
    : rest;
}

/** Reads a stored payload, dropping anything that is not a saved game. */
export function parseSavedGames(raw: string | null): SavedGame[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter(isSavedGame)
          .map(withCheckedRankRecord)
          .map(withCheckedSharedGameId)
          .map(withCheckedCreatedAt)
          .map(withCheckedSetupPlies)
      : [];
  } catch {
    return [];
  }
}

/**
 * Newest first. A game already kept is replaced whatever the count; a new
 * one throws {@link GameLimitReachedError} when there is no room for it.
 *
 * The replaced game's `sharedGameId` carries over to a `game` that has none:
 * the session writes the game it plays, which never knows it was published,
 * and a late write of it must not make a published game publishable twice.
 *
 * The replaced game's `createdAt` wins over the one `game` carries, and is
 * kept when `game` has none: a game's start is set once, by its first save,
 * and a later save (a resumed session, which never stamps one) must neither
 * erase nor move it.
 */
export function withGameAdded(
  games: SavedGame[],
  game: SavedGame,
): SavedGame[] {
  const others = games.filter((g) => g.id !== game.id);
  if (others.length === games.length && !hasRoomForNewGame(games)) {
    throw new GameLimitReachedError();
  }
  const stored = games.find((g) => g.id === game.id);
  const sharedGameId = game.sharedGameId ?? stored?.sharedGameId;
  const createdAt = stored?.createdAt ?? game.createdAt;
  return [
    {
      ...game,
      ...(sharedGameId ? { sharedGameId } : {}),
      ...(createdAt !== undefined ? { createdAt } : {}),
    },
    ...others,
  ];
}

/**
 * Records on the game `id` that it was published as `sharedGameId`. A game
 * no longer kept is left alone: there is nothing to mark, and adding it back
 * would undo its deletion.
 */
export function withGamePublished(
  games: SavedGame[],
  id: string,
  sharedGameId: string,
): SavedGame[] {
  return games.map((g) => (g.id === id ? { ...g, sharedGameId } : g));
}

/** Forgets that the game `id` was published: it can be published again. */
export function withGameUnpublished(
  games: SavedGame[],
  id: string,
): SavedGame[] {
  return games.map((g) => {
    if (g.id !== id || g.sharedGameId === undefined) return g;
    const { sharedGameId: _withdrawn, ...rest } = g;
    return rest;
  });
}

/**
 * Puts a deleted `game` back where it stood. The list is newest first by
 * its last save (`finishedAt`), so the game goes before the first one saved
 * earlier than it rather than to the top, where `withGameAdded` would put
 * it.
 *
 * It comes back whatever the count, past {@link MAX_SAVED_GAMES} too: the
 * limit is there so that no game is lost without a word, and refusing here
 * would lose the one the player asks to have back. It would refuse on a
 * device still over the limit, where a deletion leaves no room, and
 * whenever a game started meanwhile took the place.
 */
export function withGameRestored(
  games: SavedGame[],
  game: SavedGame,
): SavedGame[] {
  const others = games.filter((g) => g.id !== game.id);
  const at = others.findIndex((g) => g.finishedAt < game.finishedAt);
  return at === -1
    ? [...others, game]
    : [...others.slice(0, at), game, ...others.slice(at)];
}

/** `games` without those named in `ids`; an id no longer kept is passed over. */
export function withGamesDeleted(
  games: SavedGame[],
  ids: readonly string[],
): SavedGame[] {
  const deleted = new Set(ids);
  return games.filter((g) => !deleted.has(g.id));
}

/**
 * Puts several deleted `games` back, each by the rules of
 * {@link withGameRestored}: at its place by last save, replacing a copy
 * still kept, and past the limit where it takes that.
 */
export function withGamesRestored(
  games: SavedGame[],
  restored: readonly SavedGame[],
): SavedGame[] {
  return restored.reduce(withGameRestored, games);
}

/** What the latest `loadSavedGames` read, or null before the first. */
let lastLoaded: SavedGame[] | null = null;

export async function loadSavedGames(): Promise<SavedGame[]> {
  const games = parseSavedGames(await AsyncStorage.getItem(STORAGE_KEY));
  lastLoaded = games;
  return games;
}

/**
 * The saved games as last read, for a list's first frame: the play tab's
 * badge reads them as the app starts, so the play tab and the saved games
 * open with their rows in place instead of drawing "no games" for the
 * moment the read takes. The list reads again as it mounts, so a write
 * since is only a frame away. Null before the first read.
 */
export function lastLoadedSavedGames(): SavedGame[] | null {
  return lastLoaded;
}

const listeners = createListeners();

/**
 * Calls `listener` after every write to the saved games, for a view that
 * stays mounted while games are saved or deleted elsewhere (the play tab's
 * badge) or must catch a write still queued when it read (the saved-game
 * lists, `useSavedGames`). Returns the unsubscribe function.
 */
export function subscribeToSavedGames(listener: () => void): () => void {
  return listeners.subscribe(listener);
}

/**
 * Writes run one after another. Each is a read of the whole list followed by
 * a write of it, and a game is saved after every move: two of them
 * overlapping (the player's move, then the engine's reply a moment later)
 * would both read the old list and the second write would drop the first.
 */
let writes: Promise<void> = Promise.resolve();

function enqueueWrite(
  update: (games: SavedGame[]) => SavedGame[],
): Promise<void> {
  const run = async () => {
    const games = await loadSavedGames();
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(update(games)));
    listeners.notify();
  };
  // A failed write must not stop the ones queued behind it.
  writes = writes.then(run, run);
  return writes;
}

export function saveGame(game: SavedGame): Promise<void> {
  return enqueueWrite((games) => withGameAdded(games, game));
}

export function deleteSavedGame(id: string): Promise<void> {
  return enqueueWrite((games) => games.filter((g) => g.id !== id));
}

/**
 * Deletes the games `ids` names in one write, so either all of them go or,
 * when the write fails, none does. One `deleteSavedGame` after another
 * could stop halfway, with some games gone and one "couldn't delete" to say
 * so.
 *
 * It only touches the device, as `deleteSavedGame` does: a published game's
 * shared copy stays on the server. Withdrawing one is an action of its own,
 * with its own confirmation, and is not mixed into a clean-up of the list.
 */
export function deleteSavedGames(ids: readonly string[]): Promise<void> {
  return enqueueWrite((games) => withGamesDeleted(games, ids));
}

/** See {@link withGamePublished}. */
export function markGamePublished(
  id: string,
  sharedGameId: string,
): Promise<void> {
  return enqueueWrite((games) => withGamePublished(games, id, sharedGameId));
}

/** See {@link withGameUnpublished}. */
export function clearGamePublished(id: string): Promise<void> {
  return enqueueWrite((games) => withGameUnpublished(games, id));
}

/** Undoes `deleteSavedGame`: see {@link withGameRestored}. */
export function restoreSavedGame(game: SavedGame): Promise<void> {
  return enqueueWrite((games) => withGameRestored(games, game));
}

/**
 * Undoes `deleteSavedGames`, in one write as well: every game comes back,
 * or, when the write fails, none does and the promise rejects. See {@link withGamesRestored}.
 */
export function restoreSavedGames(games: readonly SavedGame[]): Promise<void> {
  return enqueueWrite((kept) => withGamesRestored(kept, games));
}

export async function loadSavedGame(id: string): Promise<SavedGame | null> {
  // After the queued writes, so a game saved a moment ago is found.
  await writes.catch(() => undefined);
  return (await loadSavedGames()).find((g) => g.id === id) ?? null;
}
