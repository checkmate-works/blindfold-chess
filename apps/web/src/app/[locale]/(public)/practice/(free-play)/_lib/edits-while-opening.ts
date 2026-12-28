import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';

/**
 * What a step shows once its draft has been opened: `opened`, with the fields
 * the author has changed on screen in the meantime.
 *
 * A step is usable before its draft is open, because opening may wait for a
 * save still on its way from the page before, for seconds on a slow network.
 * What is typed by then is neither on the server nor in the copy opened, so
 * dropping it, or taking the screen for what the server holds, would lose it
 * without a word. The author's own later change wins field by field, and the
 * rest comes from the copy opened, which may be newer than what they saw.
 *
 * @param shown - The content on screen when opening began.
 * @param onScreen - The content on screen now.
 * @returns `opened` itself when nothing was changed.
 */
export function withEditsWhileOpening(
  opened: PositionDraftPayload,
  shown: PositionDraftPayload,
  onScreen: PositionDraftPayload
): PositionDraftPayload {
  const edits = Object.entries(onScreen).filter(
    ([field, value]) =>
      JSON.stringify(value) !== JSON.stringify(shown[field as keyof PositionDraftPayload])
  );
  return edits.length === 0 ? opened : { ...opened, ...Object.fromEntries(edits) };
}
