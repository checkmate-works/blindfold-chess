import { useCallback, useEffect, useRef, useState } from "react";
import type { ViewInstance } from "react-native";

/**
 * How long the comment a link opened on stays highlighted: long enough to
 * find it once the scroll has settled, short enough not to read as a state
 * the comment is in.
 */
const HIGHLIGHT_MS = 2500;

/**
 * A page of comments opened on one of them, by a notification about it.
 *
 * @description
 * `focusedId` is that comment while it is to be highlighted: from the first
 * reading of the list that has it until the highlight's time is up, and
 * `null` otherwise. A comment that is not in the list (deleted, not through
 * the text check yet, its author blocked) is never focused, so the page
 * simply opens as it is: a link to a comment that is gone has nothing better
 * to show.
 *
 * `revealOnce` is called as the focused comment's view is laid out, and
 * scrolls to it the first time only: a later reading of the list must not
 * pull the page back from where the player has scrolled to.
 */
export function useOpenedOnComment(
  commentId: string | undefined,
  /** The comments the page draws; `null` until they are read. */
  shown: readonly { readonly id: string }[] | null,
): {
  readonly focusedId: string | null;
  readonly revealOnce: (
    view: ViewInstance | null,
    scrollIntoView: (view: ViewInstance | null) => void,
  ) => void;
} {
  const [ended, setEnded] = useState(false);
  const focusedId =
    !ended &&
    commentId !== undefined &&
    shown !== null &&
    shown.some((comment) => comment.id === commentId)
      ? commentId
      : null;
  useEffect(() => {
    if (focusedId === null) return;
    const timer = setTimeout(() => setEnded(true), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [focusedId]);

  const revealed = useRef(false);
  const revealOnce = useCallback(
    (
      view: ViewInstance | null,
      scrollIntoView: (view: ViewInstance | null) => void,
    ) => {
      if (revealed.current) return;
      revealed.current = true;
      scrollIntoView(view);
    },
    [],
  );

  return { focusedId, revealOnce };
}
