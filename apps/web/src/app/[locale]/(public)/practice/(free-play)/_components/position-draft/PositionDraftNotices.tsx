'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { PositionDraftReferenceReport } from '@blindfold-chess/features/position-draft';
import { FiInfo } from 'react-icons/fi';

type Props = { references: PositionDraftReferenceReport | null };

/**
 * What opening a draft changed or found about the rows it refers to: tags
 * deleted since it was saved have been taken off it, and a fork source that
 * is gone or no longer forkable means it cannot be published as it is.
 * Renders nothing when there is nothing to say.
 */
export function PositionDraftNotices({ references }: Props) {
  const t = useTranslations('practice.positionDrafts');
  if (references === null) return null;
  const dropped = references.droppedThemeIds.length + references.droppedChunkIds.length;
  const forkUnavailable = references.forkSource === 'unavailable';
  if (dropped === 0 && !forkUnavailable) return null;

  return (
    <div
      role="status"
      className="space-y-1 rounded-md border border-border bg-secondary px-3 py-2 text-sm text-muted-foreground"
    >
      {dropped > 0 && (
        <p className="flex items-center gap-2">
          <FiInfo className="h-4 w-4 flex-shrink-0" aria-hidden />
          <span>{t('droppedTags', { count: dropped })}</span>
        </p>
      )}
      {forkUnavailable && (
        <p className="flex items-center gap-2 text-destructive">
          <FiInfo className="h-4 w-4 flex-shrink-0" aria-hidden />
          <span>{t('forkSourceUnavailable')}</span>
        </p>
      )}
    </div>
  );
}
