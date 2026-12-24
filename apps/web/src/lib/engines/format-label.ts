import type { EngineConfig } from './config';
import { ENGINE_NAMES } from './types';

/**
 * Compact, user-facing label for an {@link EngineConfig} suitable for
 * dense list rows ("Level 5" / "Maia 1600"). Receives the translation
 * function rather than calling `useTranslations` itself so the helper
 * is usable from both client and server components.
 *
 * The Stockfish form intentionally drops the engine name to match the
 * pre-Maia UX where every saved game was Stockfish and the bare level
 * was unambiguous. Maia rows show the engine name because the Elo
 * alone could be read as a "player rating" rather than an opponent
 * configuration.
 */
export function formatEngineConfigLabel(config: EngineConfig, t: (key: string) => string): string {
  if (config.kind === 'maia') {
    return `${ENGINE_NAMES.maia} ${config.rating}`;
  }
  return `${t('level')} ${config.skillLevel}`;
}
