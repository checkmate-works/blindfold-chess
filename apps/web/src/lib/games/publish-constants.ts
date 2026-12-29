/**
 * Lightweight publish limits, split out from `publish-game.ts` so client
 * components (the publish form's `maxLength` attributes) can import the bounds
 * without pulling the chess-core validation graph (chess.js) into the browser
 * bundle.
 */
import {
  SHARED_GAME_DESCRIPTION_MAX_LENGTH,
  SHARED_GAME_TITLE_MAX_LENGTH,
} from '@blindfold-chess/features/mobile-api';

export const MAX_TITLE_LENGTH = SHARED_GAME_TITLE_MAX_LENGTH;
export const MAX_DESCRIPTION_LENGTH = SHARED_GAME_DESCRIPTION_MAX_LENGTH;
/** A real game never approaches this; the cap bounds abusive payloads. */
export const MAX_MOVES = 600;

/**
 * Whether an already-trimmed title may be saved: non-empty and within
 * {@link MAX_TITLE_LENGTH}. The publish and edit forms disable their submit
 * button on this, and {@link parseGameText} rejects on its negation, so the
 * forms and the server can never disagree about a title that is exactly at the limit.
 */
export function isValidGameTitle(trimmedTitle: string): boolean {
  return trimmedTitle.length > 0 && trimmedTitle.length <= MAX_TITLE_LENGTH;
}

/** A shared game's title and description as they are stored. */
export type GameText = { title: string; description: string | null };

/**
 * The title and description a member sent for a shared game, trimmed, with a
 * blank description as `null`; or the code of the first field refused, the
 * title before the description.
 *
 * Publishing and both ways of editing (the web action and the mobile API) read
 * the two fields through this, so a rule added for publishing cannot be got
 * around by editing afterwards.
 */
export function parseGameText(input: {
  title?: unknown;
  description?: unknown;
}): { ok: true; text: GameText } | { ok: false; error: 'invalid_title' | 'invalid_description' } {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!isValidGameTitle(title)) return { ok: false, error: 'invalid_title' };

  if (input.description == null) return { ok: true, text: { title, description: null } };
  if (typeof input.description !== 'string') return { ok: false, error: 'invalid_description' };
  const description = input.description.trim();
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    return { ok: false, error: 'invalid_description' };
  }
  return { ok: true, text: { title, description: description || null } };
}
