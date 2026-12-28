import type { PositionDraftSummary } from "@blindfold-chess/features/position-draft";

import type { DraftList } from "./use-draft-list";

/**
 * What the puzzle list's "+" leads to: straight to an empty composer, or to a
 * sheet that offers the member's drafts beside it.
 */
export type CreatePuzzleChoices =
  | { readonly kind: "compose" }
  | {
      readonly kind: "choose";
      /**
       * How many drafts a member may keep, when they have that many and so
       * cannot begin another; `null` while there is room.
       */
      readonly fullAt: number | null;
      /** The puzzle draft changed last, of those this app can open. */
      readonly latest: PositionDraftSummary | null;
      /**
       * The way to the list of drafts: how many puzzles it holds, `"unknown"`
       * when the drafts could not be read, or `null` for no such row, when
       * `latest` is all there is.
       */
      readonly all: number | "unknown" | null;
    };

/**
 * Decides it from the drafts as they are known when the "+" is pressed.
 *
 * @description
 * - No puzzle draft: there is nothing to choose, so the composer opens.
 * - Drafts not read yet, or not readable (offline): the sheet offers the list
 *   of drafts without a number. Opening the composer instead would leave
 *   someone who came back for a draft in front of an empty board.
 * - The limit counts position-memory drafts too, which the app does not list.
 *   A member at the limit therefore always gets the sheet, even with no
 *   puzzle draft: it says why no puzzle can be begun, and the list of drafts
 *   says where the others are.
 *
 * @param list - The member's drafts of both kinds, newest first.
 */
export function createPuzzleChoices(
  list: DraftList | "failed" | null,
): CreatePuzzleChoices {
  if (list === null || list === "failed") {
    return { kind: "choose", fullAt: null, latest: null, all: "unknown" };
  }
  const puzzles = list.drafts.filter((draft) => draft.kind === "puzzle");
  const isFull = list.drafts.length >= list.limit;
  if (puzzles.length === 0 && !isFull) return { kind: "compose" };
  const latest = puzzles.find((draft) => draft.readable) ?? null;
  const onlyLatest = puzzles.length === 1 && latest !== null;
  return {
    kind: "choose",
    fullAt: isFull ? list.limit : null,
    latest,
    all: onlyLatest && !isFull ? null : puzzles.length,
  };
}
