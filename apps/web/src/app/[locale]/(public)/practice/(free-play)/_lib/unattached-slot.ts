/**
 * The hand-off slot a first step may restore when it was opened without
 * `?draft=`, or `null`. A slot that names a draft belongs to that draft's page
 * only: restoring it here would put draft A's leftovers (or those of a draft
 * already published) into a new, unattached form, and its next save would
 * create a copy. The slot keeps its shape — the draft link is two optional
 * fields — because the editing flows read slots through the same hooks.
 */
export function unattachedSlot<Slot extends { draftId?: string }>(slot: Slot | null): Slot | null {
  return slot !== null && slot.draftId === undefined ? slot : null;
}
