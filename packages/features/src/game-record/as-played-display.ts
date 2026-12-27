import { sideToPieceColor, type Side } from "@blindfold-chess/types";

import type { BlindfoldDisplaySettings } from "../board-display";
import {
  foldBoardVisibility,
  playSettingsAreNotable,
} from "./play-settings-log";
import type { GamePlaySettings } from "./types";

/**
 * The core snapshot → {@link BlindfoldDisplaySettings} fold shared by every
 * still picture of a game "as played", for a caller that has already resolved
 * a concrete {@link GamePlaySettings}. Never null: callers decide when there
 * is nothing to reflect.
 *
 * Which board counts as hidden is {@link foldBoardVisibility}'s call. Hidden
 * pieces use the `'ghost'` style rather than `'absent'`, since an all-absent
 * picture would just be an empty board — and because a game played with Go
 * stones keeps its stones under that style, merely faded, they survive the
 * fold instead of being flattened into ghost pieces.
 */
export function foldPlaySettingsToDisplay(
  settings: GamePlaySettings,
  playerColor: Side,
): BlindfoldDisplaySettings {
  return {
    ownColor: sideToPieceColor(playerColor),
    ...foldBoardVisibility(settings),
    hiddenPieceStyle: "ghost",
  };
}

/**
 * Fold a published game's start-of-game blindfold snapshot into the settings
 * `resolvePieceDisplay` consumes, so a thumbnail can show the game "as
 * played" — ghosts for a hidden board, a single colour, or Go stones —
 * whichever position of the game it draws.
 *
 * Returns null when there is nothing to reflect — a legacy game with no
 * snapshot, or a fully-sighted standard game — so the caller renders the plain
 * thumbnail unchanged.
 */
export function playSettingsToThumbnailDisplay(
  playSettings: GamePlaySettings | null | undefined,
  playerColor: Side,
): BlindfoldDisplaySettings | null {
  if (!playSettings || !playSettingsAreNotable(playSettings)) return null;
  return foldPlaySettingsToDisplay(playSettings, playerColor);
}
