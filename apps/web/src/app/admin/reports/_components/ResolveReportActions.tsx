'use client';

import { useRef } from 'react';

import { useRouter } from 'next/navigation';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';
import { adminErrorMessageFor } from '@/app/admin/_lib/action-errors';

import { resolveReportedTarget } from '../_actions/resolveReportedTarget';

type Resolution = Parameters<typeof resolveReportedTarget>[0]['resolution'];

type Props = {
  reportIds: string[];
  expectedContentHash: string | null;
  targetType: string;
  targetId: string;
  /** The content still exists and has an admin removal (never for a profile). */
  canRemove: boolean;
  /** The target is a profile. */
  canResetProfile: boolean;
  /** There is someone to ban: the reported user, or the recorded author. */
  canBan: boolean;
};

const COMMON_LABELS = {
  reasonLabel: 'Reason (recorded in the audit log)',
  reasonPlaceholder: 'What was wrong, or why nothing was...',
  cancel: 'Cancel',
  reasonRequired: adminErrorMessageFor('reasonRequired'),
};

/**
 * The resolutions offered for one reported target. Each closes the reviewed open
 * reports on the target; which ones are offered depends on what the target is
 * (a profile can be reset but not removed) and whether it still exists.
 *
 * The page refreshes after a resolution so the reports' new state and the
 * sidebar's open count (rendered by the admin layout) both update.
 */
export function ResolveReportActions({
  reportIds,
  expectedContentHash,
  targetType,
  targetId,
  canRemove,
  canResetProfile,
  canBan,
}: Props) {
  const router = useRouter();
  const alsoBanRef = useRef<HTMLInputElement>(null);

  function act(resolution: Resolution, withBanOption = false) {
    return async (reason: string) => {
      const result = await resolveReportedTarget({
        reportIds,
        expectedContentHash,
        targetType,
        targetId,
        resolution,
        reason,
        alsoBanAuthor: withBanOption ? alsoBanRef.current?.checked === true : undefined,
      });
      if ('success' in result || ('error' in result && result.error === 'reportReviewChanged'))
        router.refresh();
      return result;
    };
  }

  const alsoBan = (label: string) =>
    canBan ? (
      <label className="flex items-center gap-2 text-sm mb-4">
        <input ref={alsoBanRef} type="checkbox" />
        {label}
      </label>
    ) : null;

  return (
    <div className="flex flex-wrap gap-2">
      {canRemove && (
        <ReasonConfirmButton
          reasonId={`report-remove-${targetId}`}
          labels={{
            ...COMMON_LABELS,
            button: 'Remove content',
            title: 'Remove reported content',
            confirm: 'Remove',
            confirming: 'Removing...',
          }}
          action={act('remove', true)}
        >
          <p className="text-sm text-muted-foreground mb-4">
            The content is deleted for everyone and the reviewed open reports on it is closed as
            actioned. The author is not notified.
          </p>
          {alsoBan('Also ban the author')}
        </ReasonConfirmButton>
      )}

      {canResetProfile && (
        <ReasonConfirmButton
          reasonId={`report-reset-${targetId}`}
          labels={{
            ...COMMON_LABELS,
            button: 'Reset profile',
            title: 'Reset reported profile',
            confirm: 'Reset',
            confirming: 'Resetting...',
          }}
          action={act('reset_profile', true)}
        >
          <p className="text-sm text-muted-foreground mb-4">
            Clears the display name, bio, flair, FIDE id, external account names and avatar. The
            username and country stay. Every open report on the profile is closed as actioned.
          </p>
          {alsoBan('Also ban the user')}
        </ReasonConfirmButton>
      )}

      {canBan && (
        <ReasonConfirmButton
          reasonId={`report-ban-${targetId}`}
          labels={{
            ...COMMON_LABELS,
            button: canResetProfile ? 'Ban user' : 'Ban author',
            title: canResetProfile ? 'Ban reported user' : 'Ban the author',
            confirm: 'Confirm Ban',
            confirming: 'Banning...',
          }}
          action={act('ban')}
        >
          <p className="text-sm text-muted-foreground mb-4">
            The user loses access immediately and any active subscription is canceled. The content
            itself is not removed. Every open report on this target is closed as actioned.
          </p>
        </ReasonConfirmButton>
      )}

      <ReasonConfirmButton
        reasonId={`report-handled-${targetId}`}
        labels={{
          ...COMMON_LABELS,
          button: 'Mark handled',
          title: 'Close reports as handled',
          confirm: 'Mark handled',
          confirming: 'Closing...',
        }}
        action={act('handled')}
      >
        <p className="text-sm text-muted-foreground mb-4">
          Closes every open report as actioned without changing anything: for content already
          removed by its author, or dealt with on another screen.
        </p>
      </ReasonConfirmButton>

      <ReasonConfirmButton
        reasonId={`report-dismiss-${targetId}`}
        labels={{
          ...COMMON_LABELS,
          button: 'Dismiss',
          title: 'Dismiss reports',
          confirm: 'Dismiss',
          confirming: 'Dismissing...',
        }}
        action={act('dismiss')}
      >
        <p className="text-sm text-muted-foreground mb-4">
          Nothing was wrong. Every open report is closed as dismissed, which counts against each
          reporter&apos;s record.
        </p>
      </ReasonConfirmButton>
    </div>
  );
}
