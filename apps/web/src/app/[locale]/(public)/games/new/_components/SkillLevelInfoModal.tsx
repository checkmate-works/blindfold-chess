'use client';

import { InfoModal } from '@/app/_components/InfoModal';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { STOCKFISH_MAX_ELO, STOCKFISH_MIN_ELO } from '@blindfold-chess/features/ai-game';

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

/**
 * What the "ELO" beside a Stockfish level means, opened from the "What the
 * ELO means" button under the level picker.
 *
 * A player reads "1320 ELO" against the rating they know from Chess.com or
 * Lichess, and a ladder starting at 1320 rather than at a beginner's rating
 * looks like a mistake. The dialog says what the number is (Stockfish's own
 * engine scale), why the ladder runs where it does (the range Stockfish
 * accepts for `UCI_Elo`), that the short thinking time makes it a guide,
 * and points a player who wants a weaker or more human opponent at Maia,
 * whose ratings are human Lichess ratings. The bounds come from the same
 * constants the engine is configured with, so the text cannot drift from
 * the levels.
 *
 * The mobile app says the same in a bottom sheet (`EloHelpSheet`), and so
 * does a phone-width screen here; a wider one shows a centred dialog.
 */
export function SkillLevelInfoModal({ isOpen, onClose }: Props) {
  const t = useTranslations('newGame.skillLevelInfo');
  const bounds = { min: STOCKFISH_MIN_ELO, max: STOCKFISH_MAX_ELO };

  return (
    <InfoModal isOpen={isOpen} onClose={onClose} title={t('title')}>
      <div className="space-y-3 text-sm leading-relaxed">
        <p>{t('what')}</p>
        <p>{t('scale')}</p>
        <p>{t('range', bounds)}</p>
        <p>{t('guide')}</p>
        <p className="text-muted-foreground">{t('maia', bounds)}</p>
      </div>
    </InfoModal>
  );
}
