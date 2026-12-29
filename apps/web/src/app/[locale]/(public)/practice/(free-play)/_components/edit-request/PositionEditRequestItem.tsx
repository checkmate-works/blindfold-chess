'use client';

import type { ReactNode } from 'react';

import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { EditRequestStatus } from '@/lib/edit-requests/shared';
import { localizeActionError } from '@/lib/i18n/localize-action-error';
import { buildReportHref } from '@/lib/moderation/reports/report-href';
import type { AuthorProfile } from '@/lib/users/author-profile';

import { ActionsMenu } from '@/app/[locale]/_components/ActionsMenu';
import { ReportedContentGate } from '@/app/[locale]/_components/ReportedContentGate';
import { EditRequestHeader } from '@/app/[locale]/_components/edit-request/EditRequestHeader';
import { EditRequestProposerComment } from '@/app/[locale]/_components/edit-request/EditRequestProposerComment';
import { EditRequestResolutionControls } from '@/app/[locale]/_components/edit-request/EditRequestResolutionControls';
import { buildResolutionLabels } from '@/app/[locale]/_components/edit-request/resolution-labels';
import { useEditRequestResolution } from '@/app/[locale]/_components/edit-request/use-edit-request-resolution';
import { useToast } from '@/app/[locale]/_contexts/ToastContext';
import { useCurrentPathAsNext } from '@/app/[locale]/_hooks/use-current-path-as-next';

import { acceptPositionEditRequest } from '../../_actions/acceptPositionEditRequest';
import { rejectPositionEditRequest } from '../../_actions/rejectPositionEditRequest';
import { withdrawPositionEditRequest } from '../../_actions/withdrawPositionEditRequest';

type Props = {
  requestId: string;
  status: EditRequestStatus;
  createdAt: Date;
  /** Proposer profile, or null when the proposer's account was hard-deleted. */
  proposer: AuthorProfile | null;
  proposerId: string | null;
  /** Detail-page path (no locale prefix) the accept / reject flow redirects to. */
  detailHref: string;
  /**
   * The added / removed chunk diff, rendered server-side (standard chunk
   * cards) and passed through the client boundary so the visual stays
   * consistent with `RelatedTags` without pulling board-rendering into
   * this client component.
   */
  diff: ReactNode;
  /** Optional proposer rationale. */
  comment: string | null;
  /** Viewer role flags resolved server-side. */
  viewerIsOwner: boolean;
  viewerIsProposer: boolean;
  locale: string;
};

const WELL_KNOWN_ERRORS = new Set([
  'signInRequired',
  'banned',
  'rateLimited',
  'unauthorized',
  'notFound',
  'alreadyResolved',
]);

/**
 * One suggestion in a position's list. Every viewer but the proposer has "⋯"
 * with Report, signed-out visitors included: the list is public, and the
 * report page sends them to sign in and back. The report is about the
 * comment, the one text the proposer wrote, so that is what folds away on
 * the reporter's own screen while the report is open; the proposed tags and
 * the owner's controls stay, since a reported suggestion can still be
 * rejected.
 */
export function PositionEditRequestItem(props: Props) {
  const t = useTranslations('practice.positionEditRequests');
  const tTopics = useTranslations('topics');
  const currentPath = useCurrentPathAsNext();
  const tToast = useTranslations('toast');
  const router = useRouter();
  const { showToast } = useToast();

  const resolution = useEditRequestResolution({
    resolve: (action) => {
      if (action === 'accept') return acceptPositionEditRequest(props.requestId);
      if (action === 'reject') return rejectPositionEditRequest(props.requestId);
      return withdrawPositionEditRequest(props.requestId);
    },
    localizeError: (code) => localizeActionError(code, t, WELL_KNOWN_ERRORS),
    onResolved: (action) => {
      // Accept / reject are owner resolutions: send the owner back to the
      // position page with a toast confirming the outcome (the linked chunks
      // there reflect an accepted change). Withdraw is the proposer dropping
      // their own row — keep them on the list so they can submit a fresh one,
      // and surface a direct toast since there's no navigation to carry a
      // `?toast=` param.
      if (action === 'withdraw') {
        showToast(tToast('editRequestWithdrawn'), 'success');
        router.refresh();
        return;
      }
      const toast = action === 'accept' ? 'edit_request_accepted' : 'edit_request_rejected';
      router.push(`${props.detailHref}?toast=${toast}` as '/practice/position-memory/[id]');
    },
  });

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-4">
      <EditRequestHeader
        proposer={props.proposer}
        createdAt={props.createdAt}
        status={props.status}
        locale={props.locale}
        labels={{
          anonymousProposer: t('anonymousProposer'),
          justNow: t('justNow'),
          // practice.positionEditRequests.status.<EditRequestStatus>: practice.positionEditRequests.status.pending, practice.positionEditRequests.status.accepted, practice.positionEditRequests.status.rejected, practice.positionEditRequests.status.withdrawn (EDIT_REQUEST_STATUSES)
          status: t(`status.${props.status}` as 'status.pending'),
        }}
        menu={
          props.viewerIsProposer ? undefined : (
            <ActionsMenu
              ariaLabel={tTopics('moreActions')}
              items={[
                {
                  key: 'report',
                  label: tTopics('report'),
                  href: buildReportHref(
                    props.locale,
                    'position_edit_request',
                    props.requestId,
                    currentPath
                  ),
                },
              ]}
            />
          )
        }
      />

      {props.diff}

      <ReportedContentGate
        targetType="position_edit_request"
        targetId={props.requestId}
        labels={{ notice: tTopics('reportedNotice'), show: tTopics('showReported') }}
      >
        <EditRequestProposerComment label={t('proposerComment')} comment={props.comment} />
      </ReportedContentGate>

      {resolution.error && (
        <p role="alert" className="text-sm text-destructive">
          {resolution.error}
        </p>
      )}

      <EditRequestResolutionControls
        resolution={resolution}
        viewerIsOwner={props.viewerIsOwner}
        viewerIsProposer={props.viewerIsProposer}
        isPending={props.status === 'pending'}
        // Positions frame rejecting a proposal as destructive; chunks do not.
        // Pre-existing divergence, preserved verbatim — see the prop's TSDoc.
        rejectVariant="destructive"
        labels={buildResolutionLabels((key) => t(`actions.${key}`))}
      />
    </div>
  );
}
