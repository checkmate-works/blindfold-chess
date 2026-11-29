'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { PositionAccuracy } from '@blindfold-chess/features/common';

import { ResultStatLine } from './ResultStatLine';
import { SegmentedProgressBar } from './SegmentedProgressBar';
import { EXTRA_SWATCH_COLOR, MISSING_BAR_COLOR, MISSING_BAR_TEXT } from './recreation-colors';

type Props = {
  accuracy: PositionAccuracy;
  /**
   * Namespace holding `accuracy`, `recreationProgress`, `correct`, `incorrect`,
   * `missing`, `extra` and `extraDescription`. The keys are spelled the same under every
   * practice module, so the namespace is all a caller has to supply.
   */
  namespace: string;
};

/**
 * How much of a position the player rebuilt: a label, a three-way bar over
 * correct / incorrect / missing squares, a note for pieces placed that the
 * original did not have, and the accuracy line. Same order and sizes as the
 * challenge result screens' summary, so the accuracy is a line under the bar
 * rather than a heading over it.
 *
 * The three segments and their colors are fixed rather than passed in, and
 * match the board overlay's (`recreation-colors.ts`). Every
 * result screen that shows this shows the same three, and the one that spelled
 * them out by hand had already fallen behind: it wrote the bar as three raw
 * divs, so it rendered zero-width blocks for empty segments and named its text
 * colors differently. Extra pieces are a note rather than a fourth segment
 * because they are not part of the total — the bar sums to the original's piece
 * count, and a surplus piece has no square in it to occupy.
 */
export function PieceRecreationProgress({ accuracy, namespace }: Props) {
  const t = useTranslations(namespace);

  return (
    <div>
      <p className="text-sm font-medium text-muted-foreground mb-2">{t('recreationProgress')}</p>
      <SegmentedProgressBar
        segments={[
          {
            key: 'correct',
            value: accuracy.correctPieces,
            color: 'bg-success',
            label: t('correct'),
          },
          {
            key: 'incorrect',
            value: accuracy.incorrectPieces,
            color: 'bg-destructive',
            label: t('incorrect'),
          },
          {
            key: 'missing',
            value: accuracy.missingPieces,
            color: MISSING_BAR_COLOR,
            textColor: MISSING_BAR_TEXT,
            label: t('missing'),
          },
        ]}
        total={accuracy.totalPieces}
      />
      {accuracy.extraPieces > 0 && (
        <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1">
          <span className={`w-3 h-3 rounded shrink-0 ${EXTRA_SWATCH_COLOR}`} aria-hidden="true" />
          <span>
            {t('extra')}: <span className="font-semibold">+{accuracy.extraPieces}</span> (
            {t('extraDescription')})
          </span>
        </p>
      )}
      <ResultStatLine className="mt-4">
        {t('accuracy')}: {accuracy.accuracy.toFixed(1)}% ({accuracy.correctPieces}/
        {accuracy.totalPieces})
      </ResultStatLine>
    </div>
  );
}
