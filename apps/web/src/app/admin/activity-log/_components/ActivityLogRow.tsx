import { AdminBadge, type AdminBadgeVariant } from '@/app/admin/_components/AdminBadge';
import { AdminExternalLink } from '@/app/admin/_components/AdminExternalLink';
import { AdminUserLink } from '@/app/admin/_components/AdminUserLink';
import { formatDateTime } from '@/app/admin/_lib/format';

import { truncateContent } from '@/lib/content/truncate-content';
import type { UserActivityLog } from '@/lib/db/schema';
import { ACTIVITY_PLATFORM_KEY, isActivityPlatform } from '@/lib/users/activity-platform';

import { type ActivityPlatformNames, PLATFORM_NOT_RECORDED } from '../_lib/platform-label';
import { type ActivityTargetLinkMap, activityTargetKey } from '../_lib/target-links';

/** Characters of the raw id shown for a target the row has no name for. */
const ID_PREFIX_LENGTH = 8;

/** Metadata budget for the collapsed `<summary>`; expanding shows the full JSON. */
const METADATA_SUMMARY_LENGTH = 60;

function actionBadgeVariant(action: string): AdminBadgeVariant {
  switch (action) {
    // Destructive / dangerous
    case 'delete_account':
    case 'delete_post':
      return 'danger';

    // Security attention
    case 'change_password':
    case 'request_password_reset':
    case 'logout':
      return 'warning';

    // Normal operations
    case 'login':
    case 'create_post':
    case 'create_reply':
    case 'like':
    case 'unlike':
      return 'info';

    // Profile / social
    case 'follow':
    case 'unfollow':
    case 'update_profile':
      return 'success';

    // Default / unknown
    default:
      return 'neutral';
  }
}

type UserLabels = {
  /** Shown for an actor or target whose account is gone. */
  deleted: string;
  /** Shown for an actor or target that never finished username setup. */
  provisional: string;
};

type ActivityTargetProps = {
  log: UserActivityLog;
  profileMap: Map<string, { username: string | null }>;
  userLabels: UserLabels;
  purgedUserIds: Set<string>;
  targetLinks: ActivityTargetLinkMap;
};

/**
 * The Target column's content, minus the `[target_type]` prefix.
 *
 * Three kinds of target, in order: a person, who links to their admin detail
 * page; a UGC row, which links out to the public page it is read on; and
 * everything else, which is the raw id — the only handle left on a target
 * whose row is gone or whose type has no page.
 */
function ActivityTarget({
  log,
  profileMap,
  userLabels,
  purgedUserIds,
  targetLinks,
}: ActivityTargetProps) {
  const metadata = log.metadata as Record<string, unknown> | null;

  if (log.targetType === 'user' && log.targetId) {
    return (
      <AdminUserLink
        userId={log.targetId}
        username={profileMap.get(log.targetId)?.username}
        deletedLabel={userLabels.deleted}
        provisionalLabel={userLabels.provisional}
        accountExists={!purgedUserIds.has(log.targetId)}
      />
    );
  }

  if (log.targetType === 'rank') {
    return (
      <span className="text-xs">
        {metadata?.rankSlug ? String(metadata.rankSlug) : (log.targetId ?? '-')}
      </span>
    );
  }

  const link =
    log.targetType && log.targetId
      ? targetLinks.get(activityTargetKey(log.targetType, log.targetId))
      : undefined;

  if (link && log.targetId) {
    return (
      <AdminExternalLink path={link.path}>
        <span className="text-xs">
          {link.label ?? `${log.targetId.slice(0, ID_PREFIX_LENGTH)}...`}
        </span>
      </AdminExternalLink>
    );
  }

  return (
    <span className="text-xs" title={log.targetId ?? undefined}>
      {log.targetId ?? '-'}
    </span>
  );
}

type ActivityLogRowProps = {
  log: UserActivityLog;
  profileMap: Map<string, { username: string | null }>;
  /** Labels for actors and targets that have no profile row to name them. */
  userLabels: UserLabels;
  /** User targets whose account is gone, from `fetchActivityLogPageData`. */
  purgedUserIds: Set<string>;
  /** Public links for this page's UGC targets, from `resolveActivityTargetLinks`. */
  targetLinks: ActivityTargetLinkMap;
  /** Labels for the Platform column. */
  platformNames: ActivityPlatformNames;
};

export function ActivityLogRow({
  log,
  profileMap,
  userLabels,
  purgedUserIds,
  targetLinks,
  platformNames,
}: ActivityLogRowProps) {
  // The platform is metadata of every entry and has a column of its own;
  // left in, it would fill the Metadata cell of rows that have nothing to say.
  const { [ACTIVITY_PLATFORM_KEY]: platform, ...metadata } = (log.metadata ?? {}) as Record<
    string,
    unknown
  >;
  const metadataStr = JSON.stringify(metadata);

  return (
    <tr key={log.id} className="border-t border-border">
      <td className="px-4 py-3">
        <AdminBadge variant={actionBadgeVariant(log.action)}>{log.action}</AdminBadge>
      </td>
      <td className="px-4 py-3">
        <AdminUserLink
          userId={log.userId}
          username={profileMap.get(log.userId)?.username}
          deletedLabel={userLabels.deleted}
          provisionalLabel={userLabels.provisional}
        />
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
        {platformNames[isActivityPlatform(platform) ? platform : PLATFORM_NOT_RECORDED]}
      </td>
      <td className="px-4 py-3">
        {log.targetType ? (
          <>
            <span className="text-muted-foreground text-xs mr-1">[{log.targetType}]</span>
            <ActivityTarget
              log={log}
              profileMap={profileMap}
              userLabels={userLabels}
              purgedUserIds={purgedUserIds}
              targetLinks={targetLinks}
            />
          </>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </td>
      <td className="px-4 py-3 align-top">
        {metadataStr !== '{}' ? (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
              {truncateContent(metadataStr, METADATA_SUMMARY_LENGTH)}
            </summary>
            <pre className="mt-2 max-w-md whitespace-pre-wrap break-words rounded bg-muted px-2 py-1 text-xs text-foreground">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          </details>
        ) : (
          <span className="text-muted-foreground">-</span>
        )}
      </td>
      <td className="px-4 py-3 text-muted-foreground">{formatDateTime(log.createdAt)}</td>
    </tr>
  );
}
