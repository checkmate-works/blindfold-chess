/**
 * Which game rank a signed-out player's finished game would have counted
 * toward, so the finish screen can name it when it invites them to sign up.
 *
 * @description
 * A signed-in player's win is reported when it ends and graded by the
 * server, which grants the rank on the spot. A guest's game is never
 * reported, so whether it satisfies the 1kyu / 1dan game requirement is
 * answered here, on the device, with the predicates the server grades with:
 * the whole 1dan bar is {@link qualifiesAsHiddenBoardWin} with the peek
 * allowance of the 1dan requirement itself, and the 1kyu bar is
 * {@link isConstrainedPlaySettings}. A pitch built on its own copy of the
 * rules could promise a rank the server would then decline.
 *
 * Both apps call it: the web over its locally saved game
 * ({@link classifyGuestPromotionQualification}, which first turns the web's
 * change log into the server's shape), the app over the rank evidence it
 * would send were the player signed in ({@link gameWinQualification}).
 */
import type { FinalGameOutcome } from "@blindfold-chess/types";

import {
  RANK_REQUIREMENTS,
  type GamePublishWinHiddenBoardRequirement,
  type RankRequirement,
  type RankSlug,
} from "../dojo-ranks/ranks";
import {
  qualifiesAsHiddenBoardWin,
  type HiddenBoardWinEvidence,
} from "../game-record/hidden-board-win";
import { isConstrainedPlaySettings } from "../game-record/play-settings-constraint";
import { normalizePlaySettingsLog } from "../game-record/play-settings-log";
import type {
  GamePlaySettings,
  MoveOperationLog,
  OperationTotals,
  PreferenceChangeLogEntry,
} from "../game-record/types";

/** The two ranks a single won game can satisfy the game requirement of. */
export type GuestPromotionQualification = Extract<RankSlug, "1kyu" | "1dan">;

function isHiddenBoardRequirement(
  requirement: RankRequirement,
): requirement is GamePublishWinHiddenBoardRequirement {
  return requirement.type === "game_publish_win_hidden_board";
}

/**
 * The 1dan game requirement — the single source for the peek allowance, so
 * this hint and the server evaluator cannot disagree on the number.
 * `undefined` would mean 1dan no longer asks for a hidden-board win; the dan
 * check is then skipped rather than guessed.
 */
const danRequirement = RANK_REQUIREMENTS["1dan"].find(isHiddenBoardRequirement);

/**
 * Everything a finished game contributes to a rank-requirement verdict, as
 * the web's saved game holds it.
 *
 * Named because several call sites carry it: this classifier, the web's
 * result report evidence (`buildRankEvidence`), and the play screen that
 * feeds both. A field added here reaches all of them at once.
 */
export type FinishedGameEvidence = {
  /** The player's terminal result. Only a win can qualify. */
  result: FinalGameOutcome | null;
  /**
   * The START-OF-GAME settings snapshot — what the result report and a
   * publish send, and what the server grades.
   */
  playSettings: GamePlaySettings | null | undefined;
  /** The mid-game preference change log (`Game.preferenceChangeLog`). */
  changeLog: readonly PreferenceChangeLogEntry[] | null | undefined;
  /**
   * Per-move aid counts (`Game.operationLogs`). Only the fallback source of
   * the peek total: undo deletes log entries along with the peeks they
   * recorded, so it is read only when {@link operationTotals} is absent.
   */
  operationLogs: readonly MoveOperationLog[] | null | undefined;
  /**
   * The monotonic lifetime counters (`Game.operationTotals`) — the peek total
   * the 1dan bar is graded on, because undo cannot shrink them. Absent on
   * games recorded before the ledger existed, which fall back to
   * {@link operationLogs}; see {@link qualifiesAsHiddenBoardWin}.
   */
  operationTotals: OperationTotals | null | undefined;
  /** Half-moves played — bounds the change-log normalization. */
  moveCount: number;
  /**
   * The position the game started from (`Game.startingFen`); absent means
   * the standard start. Together with `setupPlies` this feeds the 1dan bar's
   * "played from move 1" test.
   */
  startingFen: string | null | undefined;
  /** Seeded setup-prefix length (`Game.setupPlies`); absent means none. */
  setupPlies: number | null | undefined;
};

/**
 * Which rank's game requirement a won game satisfies, given its evidence in
 * the shape the server grades (a display-only settings log of `to` values):
 * `'1dan'` (the stricter bar) wins over `'1kyu'`, `null` means neither.
 *
 * The caller has already established that the game is a win.
 */
export function gameWinQualification(
  evidence: HiddenBoardWinEvidence,
): GuestPromotionQualification | null {
  if (!evidence.playSettings) return null;
  if (
    danRequirement &&
    qualifiesAsHiddenBoardWin(evidence, danRequirement.maxPeeks)
  ) {
    return "1dan";
  }
  if (isConstrainedPlaySettings(evidence.playSettings)) return "1kyu";
  return null;
}

/**
 * Which rank's game requirement this finished game satisfies, for the
 * signed-out finish-modal pitch and the /games publish nudge: `'1dan'` (the
 * stricter bar) wins over `'1kyu'`, `null` means no pitch.
 *
 * A UI hint only — the authority is the server, which grades the result
 * report's evidence or a published row. What this function owns beyond
 * {@link gameWinQualification} is translating the web's local game into what
 * the server will see: the change log is run through
 * `normalizePlaySettingsLog`, the exact transformation the server applies to
 * a published log.
 *
 * Ranks are evaluated independently (skip-grants allowed), so a game that
 * passes here promotes its player to the named rank on its own, even with no
 * lower ranks at all.
 */
export function classifyGuestPromotionQualification({
  result,
  playSettings,
  changeLog,
  operationLogs,
  operationTotals,
  moveCount,
  startingFen,
  setupPlies,
}: FinishedGameEvidence): GuestPromotionQualification | null {
  if (result !== "win") return null;
  return gameWinQualification({
    playSettings,
    playSettingsLog: normalizePlaySettingsLog(changeLog ?? null, moveCount),
    operationLogs,
    operationTotals,
    startingFen,
    setupPlies,
  });
}
