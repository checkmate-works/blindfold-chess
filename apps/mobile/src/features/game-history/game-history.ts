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
import type { Side } from "@blindfold-chess/types";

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
  playerColor: Side;
  skillLevel: number;
  /** Absent while the game is in progress. */
  result?: PlayerResult;
  /** SAN moves from the start position (or `startingFen`). */
  moves: string[];
  startingFen?: string;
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
 * a new one waits for the count to fall below it.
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
    (v.playerColor === "white" || v.playerColor === "black") &&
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

/** Reads a stored payload, dropping anything that is not a saved game. */
export function parseSavedGames(raw: string | null): SavedGame[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isSavedGame).map(withCheckedRankRecord)
      : [];
  } catch {
    return [];
  }
}

/**
 * Newest first. A game already kept is replaced whatever the count; a new
 * one throws {@link GameLimitReachedError} when there is no room for it.
 */
export function withGameAdded(
  games: SavedGame[],
  game: SavedGame,
): SavedGame[] {
  const others = games.filter((g) => g.id !== game.id);
  if (others.length === games.length && !hasRoomForNewGame(games)) {
    throw new GameLimitReachedError();
  }
  return [game, ...others];
}

/**
 * Puts a deleted `game` back where it stood. The list is newest first by
 * its last save (`finishedAt`), so the game goes before the first one saved
 * earlier than it rather than to the top, where `withGameAdded` would put
 * it. Needs room as a new game does: a game started meanwhile may have
 * taken the place it left.
 */
export function withGameRestored(
  games: SavedGame[],
  game: SavedGame,
): SavedGame[] {
  const others = games.filter((g) => g.id !== game.id);
  if (others.length === games.length && !hasRoomForNewGame(games)) {
    throw new GameLimitReachedError();
  }
  const at = others.findIndex((g) => g.finishedAt < game.finishedAt);
  return at === -1
    ? [...others, game]
    : [...others.slice(0, at), game, ...others.slice(at)];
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

const listeners = new Set<() => void>();

/**
 * Calls `listener` after every write to the saved games, for a view that
 * stays mounted while games are saved or deleted elsewhere (the play tab's
 * badge) or must catch a write still queued when it read (the saved-game
 * lists, `useSavedGames`). Returns the unsubscribe function.
 */
export function subscribeToSavedGames(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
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
    for (const listener of listeners) listener();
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

/** Undoes `deleteSavedGame`: see {@link withGameRestored}. */
export function restoreSavedGame(game: SavedGame): Promise<void> {
  return enqueueWrite((games) => withGameRestored(games, game));
}

export async function loadSavedGame(id: string): Promise<SavedGame | null> {
  // After the queued writes, so a game saved a moment ago is found.
  await writes.catch(() => undefined);
  return (await loadSavedGames()).find((g) => g.id === id) ?? null;
}
