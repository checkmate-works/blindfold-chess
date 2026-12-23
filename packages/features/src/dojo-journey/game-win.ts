/**
 * A won AI game as evidence for the 1kyu and 1dan requirements, without the
 * game ever being published.
 *
 * @description
 * The game requirements (`game_publish_win`, `game_publish_win_hidden_board`)
 * were first met only by publishing the game, so the server could grade the
 * stored row. A rank should not make the player hand their game to others,
 * and the app does not publish games at all, so a finished game's result
 * report (the one both apps already send for its Exp) now carries the few
 * facts the two predicates read — {@link GameWinEvidence} — and the server
 * grades those. A win that meets a requirement is recorded as that
 * requirement's {@link gameWinStepKey}, which the rank evaluator and the
 * journey read beside the published games.
 *
 * Nothing here is weaker than the published path in what it trusts: the
 * result, the settings, the settings log and the peek totals were already
 * self-reported there. What the published path added was a legality check of
 * the moves; a report carries no moves, so that check is the one thing given
 * up.
 */
import type {
  GamePlaySettings,
  OperationTotals,
  PlaySettingsChangeEntry,
} from "../game-record/types";
import { qualifiesAsHiddenBoardWin } from "../game-record/hidden-board-win";
import { isOperationTotals } from "../game-record/operation-totals";
import { POSITION_FEN_MAX_LENGTH } from "../position-draft/limits";
import { isConstrainedPlaySettings } from "../game-record/play-settings-constraint";
import {
  normalizePlaySettings,
  normalizePlaySettingsLog,
} from "../game-record/play-settings-log";
import {
  RANK_REQUIREMENTS,
  type GamePublishWinHiddenBoardRequirement,
  type GamePublishWinRequirement,
  type RankRequirement,
} from "../dojo-ranks/ranks";

/** A requirement a single won game can meet. */
export type GameWinRequirement =
  GamePublishWinRequirement | GamePublishWinHiddenBoardRequirement;

/**
 * What a finished game contributes to the game requirements: exactly the
 * fields {@link isConstrainedPlaySettings} and {@link qualifiesAsHiddenBoardWin}
 * read, plus the length the settings log is anchored within.
 */
export type GameWinEvidence = {
  /** The start-of-game settings snapshot. */
  playSettings: GamePlaySettings;
  /** Every mid-game change of a display setting, in order. */
  playSettingsLog: PlaySettingsChangeEntry[] | null;
  /** The game-lifetime counters, which undo cannot shrink. */
  operationTotals: OperationTotals;
  /** The position the game started from; null for the standard start. */
  startingFen: string | null;
  /** Moves pre-played at setup (an opening, a PGN); null for none. */
  setupPlies: number | null;
};

/**
 * The step key that records a won game meeting `requirement`.
 *
 * Keyed by the requirement, not the rank, because what the game proves is
 * the requirement's bar; the hidden-board key carries its peek allowance, so
 * a later change of the allowance does not read a win graded under the old
 * one as meeting the new. Like `exam:` keys, these are written only by the
 * server after it grades the evidence itself, and `isGuideStepKey` (the only
 * check a client's report of steps goes through) refuses them.
 *
 * The key is recorded once per player, not once per game: every game
 * requirement asks for one win (`minCount: 1`), so one key is enough. A
 * requirement that asked for more would need these counted per game.
 */
export function gameWinStepKey(requirement: GameWinRequirement): string {
  return requirement.type === "game_publish_win"
    ? "game:win"
    : `game:hidden_board_win:${requirement.maxPeeks}`;
}

/**
 * Whether a requirement asks for a won game, i.e. is earned at the board
 * rather than in a practice module.
 *
 * The one place that names the game requirement types. Both apps route such
 * a requirement to the game setup instead of a practice screen, and the
 * server grades it from a game's result report; listing the two types again
 * at each of those sites would let a third game requirement be added here
 * and missed there.
 */
export function isGameWinRequirement(
  requirement: RankRequirement,
): requirement is GameWinRequirement {
  return (
    requirement.type === "game_publish_win" ||
    requirement.type === "game_publish_win_hidden_board"
  );
}

/** Every game requirement any rank asks for. */
const GAME_WIN_REQUIREMENTS: readonly GameWinRequirement[] = Object.values(
  RANK_REQUIREMENTS,
).flatMap((requirements) => requirements.filter(isGameWinRequirement));

/** Whether one won game, described by `evidence`, meets `requirement`. */
export function gameWinMeets(
  requirement: GameWinRequirement,
  evidence: GameWinEvidence,
): boolean {
  if (requirement.type === "game_publish_win") {
    return isConstrainedPlaySettings(evidence.playSettings);
  }
  return qualifiesAsHiddenBoardWin(
    { ...evidence, operationLogs: null },
    requirement.maxPeeks,
  );
}

/**
 * The step keys a won game earns: one per game requirement it meets, without
 * repeats. Empty for a game that meets none.
 */
export function gameWinStepKeys(evidence: GameWinEvidence): string[] {
  const keys = new Set<string>();
  for (const requirement of GAME_WIN_REQUIREMENTS) {
    if (gameWinMeets(requirement, evidence)) {
      keys.add(gameWinStepKey(requirement));
    }
  }
  return [...keys];
}

/**
 * Pulls every settings change anchored past the end of the game back to its
 * last half-move.
 *
 * `normalizePlaySettingsLog` drops such an entry, which suits a published
 * replay (there is no position to show it at) but not grading: a change made
 * at move 30 and then taken back by undo to move 24 is still a change the
 * player made. Dropped, a board revealed and then undone would vanish from the
 * 1dan check; clamped, it still counts, at the end of the game. Entries that
 * are not objects with a numeric anchor are passed through for the
 * normalizer to discard.
 */
function clampLogAnchors(raw: unknown, moveCount: number): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((item: unknown) => {
    if (!item || typeof item !== "object") return item;
    const entry = item as Record<string, unknown>;
    return typeof entry.atMoveIndex === "number" &&
      entry.atMoveIndex > moveCount
      ? { ...entry, atMoveIndex: moveCount }
      : entry;
  });
}

/**
 * Checks an untrusted report of {@link GameWinEvidence}, or returns null when
 * it cannot be graded. `moveCount` is the game's length in half-moves, which
 * bounds where a settings change may be anchored.
 *
 * Fail-closed where the predicates would otherwise pass: the settings snapshot
 * and the peek totals are required (without totals the hidden-board check
 * would fall back to per-move logs, which a report does not carry, and count
 * no peeks at all). A malformed starting position or setup length is refused
 * rather than read as the standard start. The settings log is the one field
 * that may be absent, since a game in which nothing was changed has none.
 */
export function parseGameWinEvidence(
  raw: unknown,
  moveCount: number,
): GameWinEvidence | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;

  const playSettings = normalizePlaySettings(v.playSettings);
  if (!playSettings) return null;
  if (!isOperationTotals(v.operationTotals)) return null;

  let startingFen: string | null = null;
  if (v.startingFen != null) {
    if (
      typeof v.startingFen !== "string" ||
      v.startingFen.length > POSITION_FEN_MAX_LENGTH
    ) {
      return null;
    }
    startingFen = v.startingFen;
  }

  let setupPlies: number | null = null;
  if (v.setupPlies != null) {
    if (
      typeof v.setupPlies !== "number" ||
      !Number.isInteger(v.setupPlies) ||
      v.setupPlies < 0
    ) {
      return null;
    }
    setupPlies = v.setupPlies;
  }

  return {
    playSettings,
    playSettingsLog: normalizePlaySettingsLog(
      clampLogAnchors(v.playSettingsLog, moveCount),
      moveCount,
    ),
    operationTotals: {
      peeks: v.operationTotals.peeks,
      movePeeks: v.operationTotals.movePeeks,
      undos: v.operationTotals.undos,
      invalidMoves: v.operationTotals.invalidMoves,
    },
    startingFen,
    setupPlies,
  };
}
