'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';

import { reportTargetKey } from '@/lib/moderation/reports/types';
import type { ReportTargetType } from '@/lib/moderation/reports/types';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

type Props = {
  targetType: ReportTargetType;
  targetId: string;
  /** Pre-translated copy: the notice shown in place of the content, and the reveal button. */
  labels: { notice: string; show: string };
  children: ReactNode;
};

/**
 * Collapses content the viewer has reported, on the viewer's own screen, for
 * as long as the report is open: a notice and a "show" button stand in for
 * the content until the viewer chooses to see it again.
 *
 * Only posts, replies and game comments in a thread, and the suggestions in a
 * chunk's list, are wrapped. Seeing an
 * offensive comment vanish right after reporting it is what app reviewers
 * check for, and a member's open reports are few enough to ride along on the
 * session read (`useAuth().reportedTargetKeys`, from
 * `SessionUser.openReportKeys`), so the collapse works on static pages too,
 * with no per-list query. Profiles, chunks, positions and list cards are not
 * collapsed: a profile or a chunk is the whole page, and hiding it would stop
 * the reporter checking what they reported. Excluding reported items from the
 * list queries was rejected because cached counts would drift and every query
 * would need the clause.
 *
 * Once the report is resolved the key drops out of the session and the
 * content shows again; to stop seeing someone for good, the report page
 * offers blocking. The session carries at most 100 open reports, so beyond
 * that the oldest ones are no longer collapsed.
 */
export function ReportedContentGate({ targetType, targetId, labels, children }: Props) {
  const { reportedTargetKeys } = useAuth();
  const [revealed, setRevealed] = useState(false);

  if (revealed || !reportedTargetKeys.has(reportTargetKey(targetType, targetId))) {
    return <>{children}</>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground italic">
      <span>{labels.notice}</span>
      <button
        type="button"
        onClick={() => setRevealed(true)}
        className="not-italic font-medium text-primary underline-offset-2 hover:text-primary/80"
      >
        {labels.show}
      </button>
    </div>
  );
}
