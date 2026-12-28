import type { PositionDraftKind, PositionDraftSummary } from "./types";

/** The drafts of one kind to go on with instead of starting a new problem. */
export type PositionDraftOffer = {
  /** The one changed last of those this build can open; `null` for none. */
  latest: PositionDraftSummary | null;
  /** How many there are, `latest` and the ones it cannot open included. */
  count: number;
  /**
   * Whether the list of drafts has more to show than `latest`. An unreadable
   * draft counts: the list is where its reason is given and it can be deleted.
   */
  hasMore: boolean;
};

/**
 * What a "create" button offers a member beside a new problem, or `null` when
 * they have no draft of this kind and there is nothing to choose. Web and
 * mobile both ask it, so that the same drafts lead to the same choice.
 *
 * @param drafts - The member's drafts of every kind, newest first.
 */
export function positionDraftOffer(
  drafts: readonly PositionDraftSummary[],
  kind: PositionDraftKind,
): PositionDraftOffer | null {
  const ofKind = drafts.filter((draft) => draft.kind === kind);
  if (ofKind.length === 0) return null;
  const latest = ofKind.find((draft) => draft.readable) ?? null;
  return {
    latest,
    count: ofKind.length,
    hasMore: ofKind.length > (latest === null ? 0 : 1),
  };
}
