'use client';

import { useEffect } from 'react';

import { useRouter } from '@/i18n/routing';

import { type DraftsReader, takeDraftsChanged } from '../_lib/changed-drafts';
import { allLeavingSaves } from '../_lib/leaving-saves';

/**
 * Shows nothing; reads the page again when it comes up after this tab
 * changed a draft it shows, since the page may be one the router kept from
 * before the change (see `changed-drafts`), and once more when the changes an
 * editor sent on being left are through, since the page may have been read
 * before they arrived.
 */
export function RefreshOnDraftChange({ kind }: { kind: DraftsReader }) {
  const router = useRouter();
  useEffect(() => {
    let gone = false;
    const refreshIfChanged = () => {
      if (!gone && takeDraftsChanged(kind)) router.refresh();
    };
    refreshIfChanged();
    void allLeavingSaves()?.then(refreshIfChanged);
    return () => {
      gone = true;
    };
  }, [kind, router]);
  return null;
}
