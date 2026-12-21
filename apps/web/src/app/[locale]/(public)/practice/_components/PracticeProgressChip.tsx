'use client';

import { CorrectMark } from '@/app/_components/ToneIcons';
import { practiceProgressMark } from '@blindfold-chess/features/dojo-journey';

import type { PracticeMenuType } from '@/lib/practice/registry';

import { usePracticeProgress } from '@/app/[locale]/(public)/practice/_components/practice-viewer';

/**
 * A practice card's progress through its rank's practice stage, as the app's
 * card shows it: the green "Tried" chip with the done mark once every
 * challenge of the practice on its rank is tried, or a neutral "Tried n / N"
 * while several are under way (`practiceProgressMark` decides which).
 * Nothing for a guest, before the viewer is read, or for a practice its rank
 * asks no challenge of.
 *
 * The words come in from the server-rendered card, since the page is static
 * and this only picks between them.
 */
export function PracticeProgressChip({
  menuType,
  triedLabel,
  triedCountLabel,
}: {
  readonly menuType: PracticeMenuType;
  /** "Tried". */
  readonly triedLabel: string;
  /** "Tried {done} / {total}", with the two placeholders left in. */
  readonly triedCountLabel: string;
}) {
  const mark = practiceProgressMark(usePracticeProgress(menuType));
  if (mark === undefined) return null;

  if (mark.kind === 'done') {
    return (
      <span className="inline-flex min-h-6 min-w-0 items-center gap-1 rounded-sm bg-success-soft px-2 text-xs font-bold text-success-soft-foreground">
        <CorrectMark size={14} />
        <span className="truncate">{triedLabel}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex min-h-6 min-w-0 items-center rounded-sm bg-muted px-2 text-xs font-bold text-muted-foreground tabular-nums">
      <span className="truncate">
        {triedCountLabel
          .replace('{done}', String(mark.done))
          .replace('{total}', String(mark.total))}
      </span>
    </span>
  );
}
