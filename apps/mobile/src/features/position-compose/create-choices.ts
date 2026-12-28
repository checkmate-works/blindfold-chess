import {
  positionDraftOffer,
  type PositionDraftKind,
  type PositionDraftSummary,
} from "@blindfold-chess/features/position-draft";

import type { DraftList } from "./use-draft-list";

/**
 * What a problem list's "+" leads to: straight to an empty composer, or to a
 * sheet that offers the member's drafts beside it.
 */
export type CreateChoices =
  | { readonly kind: "compose" }
  | {
      readonly kind: "choose";
      /**
       * How many drafts a member may keep, when they have that many and so
       * cannot begin another; `null` while there is room.
       */
      readonly fullAt: number | null;
      /** The draft of the kind changed last, of those this app can open. */
      readonly latest: PositionDraftSummary | null;
      /**
       * The way to the list of drafts of the kind: how many it holds, `"unknown"`
       * when the drafts could not be read, or `null` for no such row, when
       * `latest` is all there is.
       */
      readonly all: number | "unknown" | null;
    };

/**
 * Decides it from the drafts as they are known when the "+" is pressed.
 *
 * @description
 * - No draft of the kind: there is nothing to choose, so the composer opens.
 * - Drafts not read yet, or not readable (offline): the sheet offers the list
 *   of drafts without a number. Opening the composer instead would leave
 *   someone who came back for a draft in front of an empty board.
 * - The limit counts the drafts of both kinds, while the list has one. A
 *   member at the limit therefore always gets the sheet, even with no draft
 *   of the kind: it says why nothing can be begun, and the list leads to the
 *   other kind's.
 *
 * @param kind - What the "+" creates.
 * @param list - The member's drafts of both kinds, newest first.
 */
export function createChoices(
  kind: PositionDraftKind,
  list: DraftList | "failed" | null,
): CreateChoices {
  if (list === null || list === "failed") {
    return { kind: "choose", fullAt: null, latest: null, all: "unknown" };
  }
  const offer = positionDraftOffer(list.drafts, kind);
  const isFull = list.drafts.length >= list.limit;
  if (offer === null && !isFull) return { kind: "compose" };
  return {
    kind: "choose",
    fullAt: isFull ? list.limit : null,
    latest: offer?.latest ?? null,
    all: isFull || offer?.hasMore ? (offer?.count ?? 0) : null,
  };
}
