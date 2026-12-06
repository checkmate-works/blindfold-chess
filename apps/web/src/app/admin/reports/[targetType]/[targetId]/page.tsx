/**
 * Content Report Detail (通報の詳細, `/admin/reports/[targetType]/[targetId]`)
 *
 * @description
 * Everything a moderator needs to decide on one reported target: each
 * report's snapshot of the content, the content as it is now (or that it is
 * gone, or edited since), its current images if it is a post still up, each
 * reporter's track record, the author's record, and the resolutions.
 *
 * The current content is read with `loadReportTargetForAdmin`, which ignores
 * who may see it (a report on content since made private must still be
 * reviewable) and so may only be called after `requireAdminPage()`.
 */
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { formatDateTime } from '@/app/admin/_lib/format';

import { getReportedTargetDetail } from '@/lib/moderation/reports/queue';
import { loadReportTargetForAdmin } from '@/lib/moderation/reports/targets';
import { isReportTargetType } from '@/lib/moderation/reports/types';
import { buildPostImagePublicUrl, isSafeStoragePath } from '@/lib/post-images/public-url';
import { isValidUUID } from '@/lib/validations/uuid';

import { AdminBadge } from '../../../_components/AdminBadge';
import { AdminDataTable } from '../../../_components/AdminDataTable';
import { AdminExternalLink } from '../../../_components/AdminExternalLink';
import { AdminPageLayout } from '../../../_components/AdminPageLayout';
import { AdminUserLink } from '../../../_components/AdminUserLink';
import { activityTargetKey, resolveTargetLinks } from '../../../activity-log/_lib/target-links';
import { RedactEvidenceButton } from '../../_components/RedactEvidenceButton';
import { ReportSnapshotView } from '../../_components/ReportSnapshotView';
import { ResolveReportActions } from '../../_components/ResolveReportActions';
import { REASON_LABELS, TARGET_TYPE_LABELS } from '../../_lib/report-display';

const STATUS_BADGES = {
  open: { variant: 'warning', label: 'Open' },
  actioned: { variant: 'success', label: 'Actioned' },
  dismissed: { variant: 'neutral', label: 'Dismissed' },
} as const;

export default async function AdminReportDetailPage({
  params,
}: {
  params: Promise<{ targetType: string; targetId: string }>;
}) {
  await requireAdminPage();

  const { targetType, targetId } = await params;
  if (!isReportTargetType(targetType) || !isValidUUID(targetId)) notFound();

  const detail = await getReportedTargetDetail(targetType, targetId);
  if (!detail) notFound();

  const [current, links, t] = await Promise.all([
    loadReportTargetForAdmin(targetType, targetId),
    resolveTargetLinks([{ targetType, targetId }]),
    getTranslations({ locale: 'en', namespace: 'Admin' }),
  ]);
  const publicLink = links.get(activityTargetKey(targetType, targetId));
  const latest = detail.reports[detail.reports.length - 1];
  const hasOpenReports = detail.reports.some((r) => r.status === 'open');
  const editedSinceLatest = current !== null && current.contentHash !== latest.contentHash;

  // The post's images as they are now: the snapshot holds only their paths.
  const currentImageUrls =
    targetType === 'topic_post' && current
      ? current.snapshot.attachments
          .filter((a) => a.kind === 'image' && a.value && isSafeStoragePath(a.value))
          .map((a) => buildPostImagePublicUrl(a.value as string))
      : [];

  const userLabels = { deletedLabel: t('deletedUser'), provisionalLabel: t('provisionalUser') };

  return (
    <AdminPageLayout
      breadcrumbs={[
        { label: t('reports.navLabel'), href: '/admin/reports' },
        { label: `${TARGET_TYPE_LABELS[targetType]} ${targetId.slice(0, 8)}` },
      ]}
      contentClassName="space-y-8"
    >
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Current state</h2>
        <div className="flex flex-wrap items-center gap-2">
          <AdminBadge variant="info">{TARGET_TYPE_LABELS[targetType]}</AdminBadge>
          {current === null ? (
            <AdminBadge variant="neutral">Already removed</AdminBadge>
          ) : editedSinceLatest ? (
            <AdminBadge variant="caution">Edited since the latest report</AdminBadge>
          ) : (
            <AdminBadge variant="success">Unchanged since the latest report</AdminBadge>
          )}
          {publicLink && (
            <AdminExternalLink path={publicLink.path}>Open public page</AdminExternalLink>
          )}
        </div>
        {current && (
          <div className="rounded border border-border p-4">
            <ReportSnapshotView snapshot={current.snapshot} />
          </div>
        )}
        {currentImageUrls.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {currentImageUrls.map((url) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                {/*
                  Plain <img>, as on the public post card: Supabase Storage is
                  not an optimizer remote pattern, and these are already
                  size-capped uploads.
                */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt="Current attachment of the reported post"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-48 w-auto rounded border border-border bg-muted object-contain"
                />
              </a>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Author</h2>
        {detail.author ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <AdminUserLink
              userId={detail.author.id}
              username={detail.author.username}
              {...userLabels}
            />
            {detail.author.banned && <AdminBadge variant="danger">Banned</AdminBadge>}
            <span className="text-muted-foreground">
              {detail.author.actionedTargetCount} reported{' '}
              {detail.author.actionedTargetCount === 1 ? 'target' : 'targets'} actioned so far
            </span>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No author on record (account deleted).</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Resolve</h2>
        {hasOpenReports ? (
          <ResolveReportActions
            reportIds={detail.reports
              .filter((report) => report.status === 'open')
              .map((report) => report.id)}
            expectedContentHash={current?.contentHash ?? null}
            targetType={targetType}
            targetId={targetId}
            canRemove={current !== null && targetType !== 'user'}
            canResetProfile={current !== null && targetType === 'user'}
            canBan={detail.author !== null && !detail.author.banned}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Every report on this target is resolved.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Reports ({detail.reports.length})</h2>
        <RedactEvidenceButton
          targetType={targetType}
          targetId={targetId}
          reportIds={detail.reports.map((report) => report.id)}
        />
        <AdminDataTable
          headers={['Reporter', 'Reason', 'Details', 'Reported', 'Status', 'Snapshot']}
          items={detail.reports}
          emptyMessage="No reports."
          renderRow={(report) => {
            const history = report.reporterId
              ? detail.reporterHistory.get(report.reporterId)
              : undefined;
            const status = STATUS_BADGES[report.status];
            return (
              <tr key={report.id} className="border-t border-border align-top">
                <td className="px-4 py-3">
                  <AdminUserLink
                    userId={report.reporterId}
                    username={report.reporterUsername}
                    {...userLabels}
                  />
                  {history && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {history.total} filed · {history.actioned} actioned · {history.dismissed}{' '}
                      dismissed
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <AdminBadge variant="neutral">{REASON_LABELS[report.reason]}</AdminBadge>
                </td>
                <td className="px-4 py-3 max-w-sm whitespace-pre-wrap break-words text-sm">
                  {report.details ?? <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  {formatDateTime(report.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <AdminBadge variant={status.variant}>{status.label}</AdminBadge>
                  {report.resolvedAt && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {formatDateTime(report.resolvedAt)}
                    </div>
                  )}
                  {current !== null && current.contentHash !== report.contentHash && (
                    <div className="mt-1">
                      <AdminBadge variant="caution">Edited since this report</AdminBadge>
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 max-w-md">
                  <details>
                    <summary className="cursor-pointer text-sm">Show</summary>
                    <div className="mt-2">
                      <ReportSnapshotView snapshot={report.snapshot} />
                    </div>
                  </details>
                </td>
              </tr>
            );
          }}
        />
      </section>
    </AdminPageLayout>
  );
}
