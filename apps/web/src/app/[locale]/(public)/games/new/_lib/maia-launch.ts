import type { MaiaRating } from '@blindfold-chess/features/ai-game/maia';

import { DEFAULT_ENGINE, type EngineKind, engineConfigFromUrlParams } from '@/lib/engines';
import type { SkillLevel } from '@/lib/games/saved-game-types';
import type { MaiaEngineAccess } from '@/lib/users/can-use-maia';
import { isMaiaUnlockedAtLevel } from '@/lib/users/maia-unlock-level';

/**
 * How the Maia card renders in the engine selector:
 *
 * - `unlocked` — viewer at or above `MAIA_UNLOCK_LEVEL`: selectable.
 * - `locked`   — viewer below it (or signed out): the card is not
 *                selectable; tapping it opens the modal that names the level
 *                that unlocks Maia.
 */
export type MaiaCardMode = 'unlocked' | 'locked';

/**
 * Derive the Maia card mode from server-resolved access state. Shared by
 * every `/games/new/*` form so the three engine selectors stay consistent.
 */
export function deriveMaiaCardMode(access: MaiaEngineAccess): MaiaCardMode {
  return isMaiaUnlockedAtLevel(access.level) ? 'unlocked' : 'locked';
}

/**
 * Engine to preselect on a game-creation form, from its `?engine=` search
 * param. The value vocabulary mirrors `engineConfigFromUrlParams` on the
 * play route (`maia`, else the default), so a link that names an engine
 * reads the same on both.
 *
 * A locked Maia card wins over the param: clicking a locked card never
 * selects it (it opens the unlock modal instead), so arriving by URL must
 * not manufacture a selected-but-locked state that no sequence of clicks
 * can produce.
 */
export function initialEngineKind(
  engineParam: string | null,
  maiaCardMode: MaiaCardMode
): EngineKind {
  return engineParam === 'maia' && maiaCardMode !== 'locked' ? 'maia' : DEFAULT_ENGINE;
}

/**
 * The engine and difficulty a game-creation form starts with, from the same
 * URL params the play route reads (`engineConfigFromUrlParams`): "Play again"
 * on a finished game links here with that game's engine and level. The
 * engine follows {@link initialEngineKind}, so a locked Maia card still wins;
 * the named difficulty is kept in its engine's slot either way, as switching
 * engines in the form keeps both. Pass the result to `useEngineSelection`.
 */
export function initialEngineSelection(
  searchParams: URLSearchParams,
  maiaCardMode: MaiaCardMode
): { initialEngine: EngineKind; initialSkillLevel?: SkillLevel; initialMaiaRating?: MaiaRating } {
  const config = engineConfigFromUrlParams(searchParams);
  return {
    initialEngine: initialEngineKind(searchParams.get('engine'), maiaCardMode),
    ...(config.kind === 'maia'
      ? { initialMaiaRating: config.rating }
      : { initialSkillLevel: config.skillLevel }),
  };
}
