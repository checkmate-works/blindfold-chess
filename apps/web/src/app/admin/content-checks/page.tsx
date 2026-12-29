/**
 * Content Check Status (自動検査の状態, `/admin/content-checks`)
 *
 * @description
 * One place to see whether the two automated content checks are set up in
 * this deployment and getting through their work: the avatar check (Amazon
 * Rekognition) and the text check of members' posts (Amazon Bedrock
 * Guardrails). Everything is read from the environment's variable names and
 * from the database; the page never calls AWS (see `./_lib/queries.ts`).
 *
 * This page answers only "are the checks working": configuration, backlog
 * and usage. What to do about something they flagged is a separate question
 * with a screen of its own, `/admin/flagged-content`, which each "Flagged"
 * number links to.
 *
 * @flow
 * 1. "Not configured": a variable listed as missing must be set for
 *    Production and redeployed (`infra/README.md`). Until then nothing is
 *    judged.
 * 2. The oldest waiting item turns amber or red while usage is under its
 *    cap: the cron is not getting through. The Sentry warnings
 *    `*-cron-failed` and the service's error beside them say why
 *    (`docs/moderation-runbook.md`).
 * 3. Usage at its cap: the rest waits for the next day by design.
 */
import type { ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { requireAdminPage } from '@/app/admin/_lib/auth';
import { formatDateTime } from '@/app/admin/_lib/format';

import { TEXT_CHECK_DAILY_BUDGET_UNITS } from '@/lib/content/text-check-budget';
import { flaggedContentHref } from '@/lib/moderation/flagged-content/kinds';
import { AVATAR_CHECK_DAILY_BUDGET } from '@/lib/users/avatar-check';

import { AdminBadge } from '../_components/AdminBadge';
import { AdminPageLayout } from '../_components/AdminPageLayout';
import {
  type CheckConfiguration,
  avatarCheckConfiguration,
  postTextCheckConfiguration,
} from './_lib/configuration';
import {
  AVATAR_WAITING_THRESHOLDS,
  POST_TEXT_WAITING_THRESHOLDS,
  STATUS_BADGES,
  type WaitingAgeThresholds,
  usageLevel,
  waitingAge,
} from './_lib/display';
import {
  type QueuedTextCheckStatus,
  getArticleTextCheckStatus,
  getAvatarCheckStatus,
  getBioTextCheckStatus,
  getChunkEditRequestTextCheckStatus,
  getChunkTextCheckStatus,
  getPositionEditRequestTextCheckStatus,
  getPostTextCheckStatus,
  getProblemRevisionTextCheckStatus,
  getProblemTextCheckStatus,
} from './_lib/queries';

export default async function AdminContentChecksPage() {
  await requireAdminPage();

  const now = new Date();
  const [
    t,
    avatar,
    postText,
    bioText,
    chunkText,
    chunkEditRequestText,
    problemText,
    problemRevisionText,
    positionEditRequestText,
    articleText,
  ] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    getAvatarCheckStatus(),
    getPostTextCheckStatus(now),
    getBioTextCheckStatus(),
    getChunkTextCheckStatus(),
    getChunkEditRequestTextCheckStatus(),
    getProblemTextCheckStatus(),
    getProblemRevisionTextCheckStatus(),
    getPositionEditRequestTextCheckStatus(),
    getArticleTextCheckStatus(),
  ]);
  const avatarConfig = avatarCheckConfiguration();
  const postTextConfig = postTextCheckConfiguration();
  const avatarUsage = usageLevel(avatar.checksLast24h, AVATAR_CHECK_DAILY_BUDGET);
  const postTextUsage = usageLevel(postText.today.units, TEXT_CHECK_DAILY_BUDGET_UNITS);

  return (
    <AdminPageLayout
      breadcrumbs={[{ label: t('contentChecks.navLabel') }]}
      contentClassName="space-y-6"
    >
      <p className="text-sm text-muted-foreground">
        Read from this deployment&apos;s environment and the database; AWS is not called from this
        page. Counts cover live members and posts only (bios: live, unbanned members; chunks: not
        deleted, with an author; chunk edit requests: on a draft chunk; problems, and the edits in
        their history that hold text: not deleted, with an author; member articles: published). What
        the checks flagged is reviewed on{' '}
        <Link href={flaggedContentHref()} className="text-primary underline">
          Flagged content
        </Link>
        .
      </p>

      <CheckSection
        id="avatar-check"
        title="Avatar check"
        service="Amazon Rekognition · checked on upload, re-checked hourly by /api/cron/check-avatars"
        config={avatarConfig}
        stubVariable="AVATAR_CHECK_STUB"
      >
        <StatGrid>
          <Stat label="Passed" value={avatar.passed} />
          <Stat label="Flagged" value={avatar.flagged} href={flaggedContentHref('avatar')} />
          <Stat label="Waiting" value={avatar.waiting} help="Never checked, or replaced since" />
          <OldestWaiting
            label="Oldest waiting"
            since={avatar.oldestWaitingSince}
            now={now}
            thresholds={AVATAR_WAITING_THRESHOLDS}
            help="Since its upload"
          />
        </StatGrid>
        <Usage
          label="Checks of uploads, last 24 hours"
          level={avatarUsage}
          notes={[
            `Site-wide cap AVATAR_CHECK_DAILY_BUDGET; once reached, uploads are refused until the 24 hours roll on.`,
            'The hourly re-check is not counted here.',
          ]}
        />
      </CheckSection>

      <CheckSection
        id="post-text-check"
        title="Post text check"
        service="Amazon Bedrock Guardrails · posts, published games, game comments, chunks, chunk edit requests, problems, their edit history, member articles, then profile bios, judged every 10 minutes by /api/cron/check-post-texts; all but posts and bios also right after they are written"
        config={postTextConfig}
        stubVariable="TEXT_CHECK_STUB"
      >
        <StatGrid>
          <Stat label="Passed" value={postText.passed} />
          <Stat label="Flagged" value={postText.flagged} href={flaggedContentHref('post')} />
          <Stat label="Waiting" value={postText.waiting} help="Never checked, or edited since" />
          <Stat
            label="Backing off"
            value={postText.backingOff}
            help="Of the waiting: the check failed on them in the last 6 hours"
          />
          <OldestWaiting
            label="Oldest in queue"
            since={postText.oldestQueuedSince}
            now={now}
            thresholds={POST_TEXT_WAITING_THRESHOLDS}
            help="Since its text was written; backing off left out"
          />
        </StatGrid>
        <QueuedTextStats
          title="Chunks: title and description (from the same budget)"
          status={chunkText}
          flaggedHref={flaggedContentHref('chunk')}
          now={now}
          sinceHelp="Since it was last written"
        />
        <QueuedTextStats
          title="Chunk edit requests: proposed title, proposed description and comment (from the same budget)"
          status={chunkEditRequestText}
          flaggedHref={flaggedContentHref('chunk_edit_request')}
          now={now}
          sinceHelp="Since it was submitted"
        />
        <QueuedTextStats
          title="Problems (puzzles and position memory): title, description and move notes (from the same budget)"
          status={problemText}
          flaggedHref={flaggedContentHref('problem')}
          now={now}
          sinceHelp="Since it was last written"
        />
        <QueuedTextStats
          title="Problem edit history: title, description and move notes, before and after each edit (from the same budget)"
          status={problemRevisionText}
          flaggedHref={flaggedContentHref('problem_revision')}
          now={now}
          sinceHelp="Since the edit was made"
        />
        <QueuedTextStats
          title="Problem edit requests: the comment, when there is one (from the same budget)"
          status={positionEditRequestText}
          flaggedHref={flaggedContentHref('position_edit_request')}
          now={now}
          sinceHelp="Since it was submitted"
        />
        <QueuedTextStats
          title="Member articles: title, excerpt and body, 5 a run, a long body in several calls (from the same budget)"
          status={articleText}
          flaggedHref={flaggedContentHref('article')}
          now={now}
          sinceHelp="Since it was last saved or published"
        />
        <div>
          <h3 className="mb-2 text-sm font-medium text-muted-foreground">
            Profile bios (judged last, from the same budget)
          </h3>
          <StatGrid>
            <Stat label="Passed" value={bioText.passed} />
            <Stat label="Flagged" value={bioText.flagged} href={flaggedContentHref('bio')} />
            <Stat label="Waiting" value={bioText.waiting} help="Never checked, or edited since" />
            <Stat
              label="Backing off"
              value={bioText.backingOff}
              help="Of the waiting: the check failed on them in the last 6 hours"
            />
          </StatGrid>
        </div>
        <Usage
          label={`Text units today (${postText.today.day}, UTC)`}
          level={postTextUsage}
          notes={[
            'Daily cap TEXT_CHECK_DAILY_BUDGET_UNITS; once reached, the rest waits for the next UTC day.',
            `Half-budget notice: ${noticeLabel(postText.today.halfNotifiedAt)}. Limit notice: ${noticeLabel(postText.today.exhaustedNotifiedAt)}.`,
          ]}
        />
      </CheckSection>
    </AdminPageLayout>
  );
}

/** The five numbers of one more kind of text the post check's cron judges. */
function QueuedTextStats({
  title,
  status,
  flaggedHref,
  now,
  sinceHelp,
}: {
  title: string;
  status: QueuedTextCheckStatus;
  flaggedHref: string;
  now: Date;
  sinceHelp: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium text-muted-foreground">{title}</h3>
      <StatGrid>
        <Stat label="Passed" value={status.passed} />
        <Stat label="Flagged" value={status.flagged} href={flaggedHref} />
        <Stat label="Waiting" value={status.waiting} help="Never checked, or changed since" />
        <Stat
          label="Backing off"
          value={status.backingOff}
          help="Of the waiting: the check failed on them in the last 6 hours"
        />
        <OldestWaiting
          label="Oldest in queue"
          since={status.oldestQueuedSince}
          now={now}
          thresholds={POST_TEXT_WAITING_THRESHOLDS}
          help={`${sinceHelp}; backing off left out`}
        />
      </StatGrid>
    </div>
  );
}

function CheckSection({
  id,
  title,
  service,
  config,
  stubVariable,
  children,
}: {
  id: string;
  title: string;
  service: string;
  config: CheckConfiguration;
  stubVariable: string;
  children: ReactNode;
}) {
  const badge = STATUS_BADGES[config.status];
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{service}</p>
        </div>
        <AdminBadge variant={badge.variant}>{badge.label}</AdminBadge>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium text-muted-foreground">Configuration</h3>
        {config.mode === 'stub' && (
          <p className="mb-2 text-sm">
            Not a production deployment: the check answers from its stub (
            <code>{stubVariable}</code>) and the variables below are not read.
          </p>
        )}
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {config.env.map((v) => (
            <li key={v.name} className="flex items-center gap-2">
              <code>{v.name}</code>
              <AdminBadge
                variant={v.present ? 'success' : config.mode === 'service' ? 'danger' : 'neutral'}
              >
                {v.present ? 'Set' : 'Missing'}
              </AdminBadge>
            </li>
          ))}
        </ul>
      </div>

      {children}
    </section>
  );
}

function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{children}</div>;
}

function StatTile({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md border border-border p-3">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <div className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{children}</div>
      {help && <p className="mt-1 text-xs text-muted-foreground">{help}</p>}
    </div>
  );
}

function Stat({
  label,
  value,
  help,
  href,
}: {
  label: string;
  value: number;
  help?: string;
  /** Where the counted items are listed; the number then links there. */
  href?: string;
}) {
  const number = value.toLocaleString('en-US');
  return (
    <StatTile label={label} help={help}>
      {href ? (
        <Link
          href={href}
          aria-label={`${number} flagged: review`}
          className="text-primary underline"
        >
          {number}
        </Link>
      ) : (
        number
      )}
    </StatTile>
  );
}

function OldestWaiting({
  label,
  since,
  now,
  thresholds,
  help,
}: {
  label: string;
  since: Date | null;
  now: Date;
  thresholds: WaitingAgeThresholds;
  help: string;
}) {
  if (!since) {
    return (
      <StatTile label={label} help={help}>
        —
      </StatTile>
    );
  }
  const age = waitingAge(since, now, thresholds);
  return (
    <StatTile label={label} help={`${help} (${formatDateTime(since)})`}>
      {age.variant === 'neutral' ? (
        age.label
      ) : (
        <span className="text-base">
          <AdminBadge variant={age.variant}>{age.label}</AdminBadge>
        </span>
      )}
    </StatTile>
  );
}

function Usage({
  label,
  level,
  notes,
}: {
  label: string;
  level: ReturnType<typeof usageLevel>;
  notes: string[];
}) {
  return (
    <div>
      <h3 className="mb-1 text-sm font-medium text-muted-foreground">{label}</h3>
      <AdminBadge variant={level.variant}>{level.label}</AdminBadge>
      <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}

function noticeLabel(at: Date | null): string {
  return at ? `handled ${formatDateTime(at)}` : 'not yet';
}
