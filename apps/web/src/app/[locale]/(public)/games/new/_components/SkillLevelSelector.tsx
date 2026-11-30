'use client';

import { useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { formatSkillLevelElo, isValidSkillLevel } from '@blindfold-chess/features/ai-game';
import {
  MAIA_RATINGS,
  type MaiaRating,
  isMaiaRating,
} from '@blindfold-chess/features/ai-game/maia';
import { FaQuestionCircle } from 'react-icons/fa';

import type { EngineKind } from '@/lib/engines';
import type { SkillLevel } from '@/lib/games/saved-game-types';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { SkillLevelInfoModal } from './SkillLevelInfoModal';

type Props = {
  engine: EngineKind;
  stockfishLevel: SkillLevel;
  onStockfishLevelChange: (value: SkillLevel) => void;
  maiaRating: MaiaRating;
  onMaiaRatingChange: (value: MaiaRating) => void;
};

const SKILL_LEVELS: SkillLevel[] = Array.from({ length: 20 }, (_, i) => (i + 1) as SkillLevel);

/**
 * Engine-aware difficulty picker. Stockfish exposes the existing 1..20
 * skill-level scale (1320..3120 Elo, then full strength at level 20). Maia exposes its
 * official 600..2600/step-200 catalog of trained ratings, matching the
 * maiachess.com "Play Maia" picker — values like 1140 or 1480 that the
 * old linear mapping produced are no longer reachable from the UI.
 *
 * Under the Stockfish picker, "What the ELO means" opens
 * {@link SkillLevelInfoModal}: the ladder starts at 1320, which reads as a
 * mistake to anyone measuring it against a human rating. The mobile app
 * puts the same explanation behind a "?" that opens a bottom sheet; a
 * labelled button says more than a bare icon on a page, and the web has no
 * half-modal, so it opens a centred dialog. Maia's ratings are human
 * Lichess ratings and need no such note.
 *
 * Both engine states are passed through as separate fields so that
 * flipping the engine in {@link EngineSelector} does not clobber the
 * previously-chosen value on either side.
 */
export function SkillLevelSelector({
  engine,
  stockfishLevel,
  onStockfishLevelChange,
  maiaRating,
  onMaiaRatingChange,
}: Props) {
  const t = useTranslations('newGame');
  const [eloInfoOpen, setEloInfoOpen] = useState(false);

  const handleChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const parsed = parseInt(event.target.value, 10);
    if (engine === 'maia') {
      if (isMaiaRating(parsed)) onMaiaRatingChange(parsed);
      return;
    }
    if (isValidSkillLevel(parsed)) onStockfishLevelChange(parsed);
  };

  return (
    <div data-tour-id="skill-level-selector">
      <select
        value={engine === 'maia' ? maiaRating : stockfishLevel}
        onChange={handleChange}
        aria-label={t('selectLevel')}
        className="w-full p-3 rounded-md border border-border bg-background text-foreground hover:border-muted-foreground focus:border-foreground focus:outline-none transition-all"
      >
        {engine === 'maia'
          ? MAIA_RATINGS.map((rating) => (
              <option key={rating} value={rating}>
                {t('maiaRatingOption', { rating })}
              </option>
            ))
          : SKILL_LEVELS.map((level) => (
              <option key={level} value={level}>
                {t('levelWithNumber', { level })} ({formatSkillLevelElo(level)} ELO)
              </option>
            ))}
      </select>
      {engine === 'stockfish' && (
        <>
          <button
            type="button"
            onClick={() => setEloInfoOpen(true)}
            className={`mt-2 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground transition-colors ${FOCUS_RING_CLASSES}`}
          >
            <FaQuestionCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {t('skillLevelInfo.open')}
          </button>
          <SkillLevelInfoModal isOpen={eloInfoOpen} onClose={() => setEloInfoOpen(false)} />
        </>
      )}
    </div>
  );
}
