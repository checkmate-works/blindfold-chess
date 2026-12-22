import type { GameGifVariant } from './constants';
import { PLAYED_GIF_RENDER_VERSION } from './constants';

/** The Storage bucket the rendered replay GIFs are cached in. */
export const GAME_GIFS_BUCKET = 'game-gifs';

/** The folder that holds every cached GIF of one game, whatever the variant or render version. */
export function gameGifsPrefix(gameId: string): string {
  return `gifs/${gameId}`;
}

/** Where the cached GIF of one variant of a game lives. */
export function gameGifStorageKey(gameId: string, variant: GameGifVariant): string {
  // 'played' output changes whenever PLAYED_GIF_RENDER_VERSION bumps, so its
  // Storage key carries the version — an old render never shadows a new one.
  // 'plain' has no version, on the premise that its output does not change;
  // see PLAYED_GIF_RENDER_VERSION's TSDoc for the one time that premise broke.
  return variant === 'played'
    ? `${gameGifsPrefix(gameId)}/played-v${PLAYED_GIF_RENDER_VERSION}.gif`
    : `${gameGifsPrefix(gameId)}/plain.gif`;
}
