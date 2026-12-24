'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';

type Props = {
  /** Whether the last press of "Continue" was stopped by a draft that could not be saved. */
  blocked: boolean;
  sync: Pick<PositionDraftSync, 'conflict' | 'status'>;
};

/**
 * Why "Continue" seemed to do nothing, said next to that button. Not shown
 * while the conflict dialog is open (it explains itself and holds focus), and
 * gone once a later save succeeds, when "Continue" will work.
 */
export function ContinueBlockedNotice({ blocked, sync }: Props) {
  const t = useTranslations('practice.positionDrafts');
  if (!blocked || sync.conflict !== null || sync.status === 'saved') return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {t('statusError')}
    </p>
  );
}
