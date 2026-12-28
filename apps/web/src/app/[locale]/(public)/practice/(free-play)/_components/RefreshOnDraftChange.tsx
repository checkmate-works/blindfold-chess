'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/routing';
import type { PositionDraftKind } from '@blindfold-chess/features/position-draft';

import { takeDraftsChanged } from '../_lib/changed-drafts';

/**
 * Renders nothing; reads the page again when it comes up after this tab
 * changed a draft of `kind`, since the page may be one the router kept from
 * before the change (see `changed-drafts`).
 */
export function RefreshOnDraftChange({ kind }: { kind: PositionDraftKind }) {
  const router = useRouter();
  useEffect(() => {
    if (takeDraftsChanged(kind)) router.refresh();
  }, [kind, router]);
  return null;
}
