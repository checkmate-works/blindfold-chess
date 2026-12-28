import { isBoardEmpty } from '@blindfold-chess/features/chess-core/fen';
import {
  type PositionDraftPayload,
  positionDraftPayloadKey,
} from '@blindfold-chess/features/position-draft';

/**
 * A string equal for two contents of a create form exactly when going from
 * one to the other is not worth calling a change, for telling whether an
 * author has touched a form that is not a saved draft yet.
 *
 * Both create forms (position-memory and puzzle) start pre-populated: a
 * default title is always present, and a fork or a `?fen=` / `?chunk=`
 * injection seeds the board, the tags and the text. So "touched" means
 * "differs from what the form opened with", never "is not empty"; otherwise
 * opening the form and leaving would already leave a draft behind.
 *
 * Looser than `positionDraftPayloadKey`: spaces around the text and the order
 * of the tags do not count, and a board without a piece is the same as no
 * position, whichever side is to move on it.
 */
export function untouchedContentKey(payload: PositionDraftPayload): string {
  const fen = payload.fen.trim();
  return positionDraftPayloadKey({
    ...payload,
    fen: isBoardEmpty(fen) ? '' : fen,
    title: payload.title.trim(),
    description: payload.description.trim(),
    themeIds: payload.themeIds.toSorted(),
    chunkIds: payload.chunkIds.toSorted(),
  });
}
