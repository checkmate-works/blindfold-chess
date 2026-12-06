import type { BoardVisibility } from "@blindfold-chess/features/game-preferences";
import type { Side } from "@blindfold-chess/types";

import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

export type RecallSettings = {
  /** The PGN last pasted, kept so a recall can be repeated. */
  pgn: string;
  playerColor: Side;
  /**
   * "Auto-fill opponent's moves", as the player last left it on the setup
   * screen or in a session's gear sheet. Every recall starts with it, from
   * the setup, an AI game or a saved game alike. Off until the player turns
   * it on: on a first recall, moves appearing that the player did not
   * enter are confusing, while entering the opponent's too is plain.
   */
  autoOpponent: boolean;
  /**
   * How a session's board is shown, set from the session's gear. It is
   * recall's own, apart from the AI game's `boardVisibility` preference:
   * looking at the board means something different in each (in a game it is
   * the position being played, here it is the help the player allows
   * themselves while remembering), so a player who plays games without a
   * board may still want one here, and the other way round.
   */
  boardVisibility: BoardVisibility;
};

export const DEFAULT_RECALL_SETTINGS: RecallSettings = {
  pgn: "",
  playerColor: "white",
  autoOpponent: false,
  boardVisibility: "peek",
};

/**
 * A short, famous game offered to try the drill without a PGN at hand
 * (Morphy vs. the Duke of Brunswick and Count Isouard, Paris 1858).
 */
export const SAMPLE_PGN =
  "1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#";

/**
 * The recall setup's param that fills in `SAMPLE_PGN` with White to recall,
 * applied once (`useSettingParam`): the algebraic-notation article's sample
 * game is the same game, and its "recall this game" opens the setup so.
 * White, since the article follows Morphy, though a new PGN otherwise
 * picks the side not to move after its last move.
 */
export const RECALL_SAMPLE_PARAM = "sample";

export const useRecallSettings = () =>
  useAsyncStorageSettings<RecallSettings>(
    "RECALL_SETTINGS",
    DEFAULT_RECALL_SETTINGS,
  );
