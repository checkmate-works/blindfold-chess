import type { ModerationErrorKey } from "./moderation-errors";

/**
 * What a block or an unblock has to say once it is done, for the screen
 * the action was taken on.
 * - `blocked` / `unblocked` — with Undo, which runs the opposite call.
 * - `failed` — the words for the failure, no action.
 */
export type ModerationNoticeKind =
  | {
      readonly kind: "blocked" | "unblocked";
      readonly name: string;
      readonly undo: () => void;
    }
  | { readonly kind: "failed"; readonly errorKey: ModerationErrorKey };

export type ModerationNotice = ModerationNoticeKind & {
  readonly postedAt: number;
};

/**
 * How long a notice waits for a `ModerationSnackbar` to take it. The block
 * runs from a sheet that closes as it posts; a notice nobody takes in that
 * time (the screen was left meanwhile) is stale and dropped rather than
 * shown on whichever screen renders the snackbar next.
 */
export const MODERATION_NOTICE_CLAIM_WINDOW_MS = 3000;

let current: ModerationNotice | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/**
 * Hands a notice to the snackbar of the focused screen.
 *
 * A store rather than state in `PlayerActionsSheet`, because the snackbar
 * cannot be drawn by the sheet: while the native sheet is up it covers the
 * screen's bottom edge, and the sheet closes as the block is done. The screen
 * draws `ModerationSnackbar` along its own bottom instead. A newer notice
 * replaces one not yet taken.
 */
export function postModerationNotice(
  notice: ModerationNoticeKind,
  now = Date.now(),
): void {
  current = { ...notice, postedAt: now };
  emit();
}

export function getModerationNotice(): ModerationNotice | null {
  return current;
}

/** Takes the pending notice, once; `null` when none, or when it is stale. */
export function takeModerationNotice(
  now = Date.now(),
): ModerationNotice | null {
  const notice = current;
  if (!notice) return null;
  current = null;
  emit();
  if (now - notice.postedAt > MODERATION_NOTICE_CLAIM_WINDOW_MS) return null;
  return notice;
}

export function subscribeModerationNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
