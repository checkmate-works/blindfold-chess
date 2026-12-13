'use client';

import { useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { FiInfo } from 'react-icons/fi';

import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';

type Props = {
  pendingNew: PositionDraftSync['pendingNew'];
  /** Put the kept content into the editor. */
  onRestore: (payload: PositionDraftPayload) => void;
};

/**
 * Offers back content whose first save failed on an earlier visit (it never
 * became a server draft, so it lives only on this device).
 *
 * Restoring hides the banner but leaves the device copy in place until a
 * save succeeds, so closing the tab right after restoring still loses
 * nothing. Discarding forgets the copy.
 */
export function PendingDraftBanner({ pendingNew, onRestore }: Props) {
  const t = useTranslations('practice.positionDrafts');
  const [restored, setRestored] = useState(false);
  if (pendingNew === null || restored) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-secondary px-3 py-2 text-sm"
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <FiInfo className="h-4 w-4 flex-shrink-0" aria-hidden />
        <span>{t('pendingNewBanner')}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onRestore(pendingNew.payload);
            setRestored(true);
          }}
          className="rounded border border-primary px-2 py-1 text-xs text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
        >
          {t('pendingNewRestore')}
        </button>
        <button
          type="button"
          onClick={pendingNew.discard}
          className="rounded border border-destructive px-2 py-1 text-xs text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
        >
          {t('pendingNewDiscard')}
        </button>
      </div>
    </div>
  );
}
