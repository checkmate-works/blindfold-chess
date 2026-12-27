'use client';

import { useCopyToClipboard } from '@/_hooks/useCopyToClipboard';
import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { analyzablePosition } from '@blindfold-chess/features/chess-core';
import { fenToLichessUrl } from '@blindfold-chess/features/chess-core/fen';
import { FaCheck, FaCopy, FaExternalLinkAlt } from 'react-icons/fa';

import { UI_TIMEOUTS } from '@/app/[locale]/_constants/ui-timeouts';

const NAMESPACE = 'practice.recreationFen';

/**
 * "Copy FEN" and "Analyze on Lichess" side by side, under a result board.
 * The Lichess one is a real link rather than a `window.open` button, so it
 * can be middle-clicked or have its URL copied.
 */
export function FenActions({ fen }: { fen: string }) {
  const t = useTranslations(NAMESPACE);
  const { copied, failed, copy } = useCopyToClipboard(UI_TIMEOUTS.FEN_COPY_DURATION);

  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        onClick={() => copy(fen)}
        variant="secondary"
        size="sm"
        fullWidth
        icon={copied ? <FaCheck className="w-3 h-3" /> : <FaCopy className="w-3 h-3" />}
      >
        <span aria-live="polite">
          {copied ? t('fenCopied') : failed ? t('copyFailed') : t('copyFen')}
        </span>
      </Button>
      <a href={fenToLichessUrl(fen)} target="_blank" rel="noopener noreferrer" className="block">
        <Button
          asChild
          variant="secondary"
          size="sm"
          fullWidth
          icon={<FaExternalLinkAlt className="w-3 h-3" />}
        >
          {t('analyzeOnLichess')}
        </Button>
      </a>
    </div>
  );
}

/**
 * {@link FenActions} for the player's board, offered only when the board is a
 * legal position (`analyzablePosition`), with the FEN that check rebuilds: the
 * original's castling rights and en-passant target cut down to what the
 * rebuilt pieces support. Otherwise one muted line says why there is nothing
 * to copy or analyse, so the buttons are not simply missing.
 */
export function RecreationFenActions({ fen }: { fen: string }) {
  const t = useTranslations(NAMESPACE);
  const result = analyzablePosition(fen);
  if (result.ok) return <FenActions fen={result.fen} />;
  // practice.recreationFen.unanalyzable.kings, .pawn_placement, .piece_count,
  // .opponent_in_check, .illegal_position
  return <p className="text-sm text-muted-foreground">{t(`unanalyzable.${result.reason}`)}</p>;
}
