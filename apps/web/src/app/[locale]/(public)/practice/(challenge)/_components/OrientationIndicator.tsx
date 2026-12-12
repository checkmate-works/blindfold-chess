'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

type Props = {
  /** The side the board is seen from; anything but `white` shows as black. */
  orientation: 'white' | 'black' | undefined;
};

/**
 * The side a question is asked from: a dot in that side's colour beside
 * "White to move" / "Black to move". Renders the dot and the label only, so
 * each screen keeps its own row around them (and keeps the row's height when
 * it leaves the indicator out during the challenge countdown).
 */
export function OrientationIndicator({ orientation }: Props) {
  const t = useTranslations('practice.coordinateQuiz');

  return (
    <>
      <div
        className={`w-5 h-5 rounded-full border-2 ${
          orientation === 'white'
            ? 'bg-white border-gray-800 dark:border-gray-600'
            : 'bg-gray-800 dark:bg-gray-700 border-gray-800 dark:border-gray-600'
        }`}
      />
      <span className="text-sm font-medium text-muted-foreground">
        {orientation === 'white' ? t('whiteToMove') : t('blackToMove')}
      </span>
    </>
  );
}
