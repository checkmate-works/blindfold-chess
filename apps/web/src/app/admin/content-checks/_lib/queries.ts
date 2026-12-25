/**
 * What the admin status panel reads about the automated content checks: the
 * verdicts recorded on rows and the checks' daily usage, all from the
 * database.
 *
 * @design Never call AWS from here
 * Both services bill per call and each call counts against the checks' daily
 * caps; the app's IAM roles also allow nothing but the check itself, so there
 * is no free "ping". Whether a check works is read off what it leaves behind:
 * rows that keep leaving the waiting state, and usage that moves. The cron
 * runs are not recorded anywhere, so the age of the oldest waiting row stands
 * in for "is the cron getting through": it grows while nothing is judged and
 * drops when the queue drains.
 */
import { utcDateKey } from '@blindfold-chess/features/exp';
import { type AnyColumn, type SQL, eq, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import 'server-only';

import {
  articleCheckPopulation,
  avatarCheckPopulation,
  bioCheckPopulation,
  chunkCheckPopulation,
  chunkEditRequestCheckPopulation,
  postCheckPopulation,
} from '@/lib/content/check-population';
import { textCheckBackingOffSql, textCheckRetryDueSql } from '@/lib/content/text-check-queue';
import {
  articleTextHashSql,
  articles,
  chunkEditRequestTextHashSql,
  chunkEditRequests,
  chunkTextHashSql,
  chunks,
  db,
  profileBioHashSql,
  profiles,
  textCheckUsage,
  topicPostContentHashSql,
  topicPosts,
} from '@/lib/db';
import { RATE_LIMITS, countActionEventsInWindow } from '@/lib/security/rate-limit';

export type AvatarCheckStatus = {
  /** Live members whose current avatar was judged `passed`. */
  passed: number;
  /** Live members whose current avatar was judged `flagged`. */
  flagged: number;
  /** Live members whose current avatar has no verdict: never checked, or replaced since. */
  waiting: number;
  /**
   * Since when the longest-waiting avatar has waited: its upload time, read
   * from the `?t=<epoch ms>` cache-buster every upload appends to the URL, or
   * the profile's creation when the URL has none (an avatar older than that
   * convention). `profiles.updated_at` is not used: any edit of the profile
   * moves it. `null` when nothing waits.
   */
  oldestWaitingSince: Date | null;
  /**
   * Checks of members' uploads in the last 24 hours, the count the site-wide
   * `AVATAR_CHECK_DAILY_BUDGET` is held against. The hourly cron's re-checks
   * record no event and are not in it.
   */
  checksLast24h: number;
};

export type PostTextCheckStatus = {
  /** Live posts whose current text was judged `passed`. */
  passed: number;
  /** Live posts whose current text was judged `flagged`. */
  flagged: number;
  /** Live posts whose current text has no verdict: never checked, or edited since. */
  waiting: number;
  /**
   * Of {@link waiting}, the posts the cron skips for now because the check
   * failed on them in the last `TEXT_CHECK_RETRY_AFTER_HOURS` hours.
   */
  backingOff: number;
  /**
   * Since when the longest-waiting post the cron would take next has waited:
   * when its current text was written (`updated_at`, which the cron leaves
   * alone). Posts backing off are left out, as their wait is deliberate.
   * `null` when no post is in the queue.
   */
  oldestQueuedSince: Date | null;
  /** Today's (UTC) usage of the daily budget; zero units before the first check of the day. */
  today: {
    day: string;
    units: number;
    halfNotifiedAt: Date | null;
    exhaustedNotifiedAt: Date | null;
  };
};

/**
 * The bios the text check judges (`checkUncheckedBios`): those of live,
 * unbanned members. It spends the post check's daily budget, so its usage is
 * the post check's `today`.
 */
export type BioTextCheckStatus = {
  /** Bios whose current text was judged `passed`. */
  passed: number;
  /** Bios whose current text was judged `flagged`. */
  flagged: number;
  /** Bios whose current text has no verdict: never checked, or edited since. */
  waiting: number;
  /** Of {@link waiting}, the bios the cron skips for now because the check failed on them. */
  backingOff: number;
};

/** The avatar check's {@link AvatarCheckStatus}: one query over `profiles`, one count of events. */
export async function getAvatarCheckStatus(): Promise<AvatarCheckStatus> {
  const judgedCurrent = sql`${profiles.avatarCheckUrl} = ${profiles.avatarUrl}`;
  const waiting = sql`${profiles.avatarCheckUrl} IS DISTINCT FROM ${profiles.avatarUrl}`;
  // `?t=` holds `Date.now()` of the upload: 13 digits until the year 2286.
  const uploadedAt = sql`to_timestamp(substring(${profiles.avatarUrl} from '[?&]t=([0-9]{13})')::bigint / 1000.0)`;

  const [[row], checksLast24h] = await Promise.all([
    db
      .select({
        passed:
          sql<number>`count(*) filter (where ${profiles.avatarCheckVerdict} = 'passed' and ${judgedCurrent})`.mapWith(
            Number
          ),
        flagged:
          sql<number>`count(*) filter (where ${profiles.avatarCheckVerdict} = 'flagged' and ${judgedCurrent})`.mapWith(
            Number
          ),
        waiting: sql<number>`count(*) filter (where ${waiting})`.mapWith(Number),
        oldestWaitingSince:
          sql<Date | null>`min(coalesce(${uploadedAt}, ${profiles.createdAt})) filter (where ${waiting})`.mapWith(
            profiles.createdAt
          ),
      })
      .from(profiles)
      .where(avatarCheckPopulation()),
    countActionEventsInWindow(RATE_LIMITS.checkAvatar),
  ]);

  return {
    passed: row?.passed ?? 0,
    flagged: row?.flagged ?? 0,
    waiting: row?.waiting ?? 0,
    oldestWaitingSince: row?.oldestWaitingSince ?? null,
    checksLast24h,
  };
}

/**
 * The post text check's {@link PostTextCheckStatus}: one query over
 * `topic_posts` (its waiting and backing-off conditions are the cron's own),
 * one read of today's `text_check_usage` row.
 *
 * @param now - The instant whose UTC date is the budget's day.
 */
export async function getPostTextCheckStatus(now: Date = new Date()): Promise<PostTextCheckStatus> {
  const hash = topicPostContentHashSql();
  const judgedCurrent = sql`${topicPosts.contentCheckHash} = ${hash}`;
  const waiting = sql`${topicPosts.contentCheckHash} IS DISTINCT FROM ${hash}`;
  const backingOff = textCheckBackingOffSql(topicPosts.contentCheckFailedAt);
  const queued = textCheckRetryDueSql(topicPosts.contentCheckFailedAt);
  const day = utcDateKey(now);

  const [[row], [usage]] = await Promise.all([
    db
      .select({
        passed:
          sql<number>`count(*) filter (where ${topicPosts.contentCheckVerdict} = 'passed' and ${judgedCurrent})`.mapWith(
            Number
          ),
        flagged:
          sql<number>`count(*) filter (where ${topicPosts.contentCheckVerdict} = 'flagged' and ${judgedCurrent})`.mapWith(
            Number
          ),
        waiting: sql<number>`count(*) filter (where ${waiting})`.mapWith(Number),
        backingOff: sql<number>`count(*) filter (where ${waiting} and ${backingOff})`.mapWith(
          Number
        ),
        oldestQueuedSince:
          sql<Date | null>`min(${topicPosts.updatedAt}) filter (where ${waiting} and ${queued})`.mapWith(
            topicPosts.updatedAt
          ),
      })
      .from(topicPosts)
      .where(postCheckPopulation()),
    db.select().from(textCheckUsage).where(eq(textCheckUsage.day, day)),
  ]);

  return {
    passed: row?.passed ?? 0,
    flagged: row?.flagged ?? 0,
    waiting: row?.waiting ?? 0,
    backingOff: row?.backingOff ?? 0,
    oldestQueuedSince: row?.oldestQueuedSince ?? null,
    today: {
      day,
      units: usage?.units ?? 0,
      halfNotifiedAt: usage?.halfNotifiedAt ?? null,
      exhaustedNotifiedAt: usage?.exhaustedNotifiedAt ?? null,
    },
  };
}

/**
 * The bio text check's {@link BioTextCheckStatus}: one query over
 * `profiles`, with the cron's own waiting and backing-off conditions. No
 * "oldest waiting" age: a profile records no time its bio was written
 * (`updated_at` moves on any edit of the profile and on every verdict).
 */
export async function getBioTextCheckStatus(): Promise<BioTextCheckStatus> {
  const hash = profileBioHashSql();
  const judgedCurrent = sql`${profiles.bioCheckHash} = ${hash}`;
  const waiting = sql`${profiles.bioCheckHash} IS DISTINCT FROM ${hash}`;
  const backingOff = textCheckBackingOffSql(profiles.bioCheckFailedAt);

  const [row] = await db
    .select({
      passed:
        sql<number>`count(*) filter (where ${profiles.bioCheckVerdict} = 'passed' and ${judgedCurrent})`.mapWith(
          Number
        ),
      flagged:
        sql<number>`count(*) filter (where ${profiles.bioCheckVerdict} = 'flagged' and ${judgedCurrent})`.mapWith(
          Number
        ),
      waiting: sql<number>`count(*) filter (where ${waiting})`.mapWith(Number),
      backingOff: sql<number>`count(*) filter (where ${waiting} and ${backingOff})`.mapWith(Number),
    })
    .from(profiles)
    .where(bioCheckPopulation());

  return {
    passed: row?.passed ?? 0,
    flagged: row?.flagged ?? 0,
    waiting: row?.waiting ?? 0,
    backingOff: row?.backingOff ?? 0,
  };
}

/**
 * One more kind of text the text check judges from the post check's budget,
 * counted over the rows its job takes (`check-population.ts`): chunks, chunk
 * edit requests or member articles.
 */
export type QueuedTextCheckStatus = {
  /** Rows whose current text was judged `passed`. */
  passed: number;
  /** Rows whose current text was judged `flagged`. */
  flagged: number;
  /** Rows whose current text has no verdict: never checked, or changed since. */
  waiting: number;
  /** Of {@link waiting}, the rows the job skips for now because the check failed on them. */
  backingOff: number;
  /**
   * Since when the longest-waiting row the job would take next has waited:
   * when it was last written. Rows backing off are left out, as their wait
   * is deliberate. `null` when nothing is in the queue.
   */
  oldestQueuedSince: Date | null;
};

type QueuedTextCheckSource = {
  table: PgTable;
  population: SQL;
  /** The hash of the row's current text, as the job computes it. */
  currentHash: SQL<string>;
  checkHash: AnyColumn;
  verdict: AnyColumn;
  failedAt: AnyColumn;
  /** When the row's text was last written; the check's own writes leave it alone. */
  writtenAt: AnyColumn;
};

/** The counts of one kind: one query, with the job's own waiting and backing-off conditions. */
async function queuedTextCheckStatus(
  source: QueuedTextCheckSource
): Promise<QueuedTextCheckStatus> {
  const judgedCurrent = sql`${source.checkHash} = ${source.currentHash}`;
  const waiting = sql`${source.checkHash} IS DISTINCT FROM ${source.currentHash}`;
  const backingOff = textCheckBackingOffSql(source.failedAt);
  const queued = textCheckRetryDueSql(source.failedAt);

  const [row] = await db
    .select({
      passed:
        sql<number>`count(*) filter (where ${source.verdict} = 'passed' and ${judgedCurrent})`.mapWith(
          Number
        ),
      flagged:
        sql<number>`count(*) filter (where ${source.verdict} = 'flagged' and ${judgedCurrent})`.mapWith(
          Number
        ),
      waiting: sql<number>`count(*) filter (where ${waiting})`.mapWith(Number),
      backingOff: sql<number>`count(*) filter (where ${waiting} and ${backingOff})`.mapWith(Number),
      // A timestamp column's own decoder, which an `AnyColumn` does not type.
      oldestQueuedSince:
        sql<Date | null>`min(${source.writtenAt}) filter (where ${waiting} and ${queued})`.mapWith(
          (value: unknown) => source.writtenAt.mapFromDriverValue(value) as Date
        ),
    })
    .from(source.table)
    .where(source.population);

  return {
    passed: row?.passed ?? 0,
    flagged: row?.flagged ?? 0,
    waiting: row?.waiting ?? 0,
    backingOff: row?.backingOff ?? 0,
    oldestQueuedSince: row?.oldestQueuedSince ?? null,
  };
}

/**
 * The chunk text check's status (`checkUncheckedChunkTexts`): live chunks
 * with an author account. A chunk's wait is counted from `updated_at`, which
 * an edit or an accepted edit request moves and a verdict does not.
 */
export function getChunkTextCheckStatus(): Promise<QueuedTextCheckStatus> {
  return queuedTextCheckStatus({
    table: chunks,
    population: chunkCheckPopulation(),
    currentHash: chunkTextHashSql(),
    checkHash: chunks.contentCheckHash,
    verdict: chunks.contentCheckVerdict,
    failedAt: chunks.contentCheckFailedAt,
    writtenAt: chunks.updatedAt,
  });
}

/**
 * The chunk edit request text check's status
 * (`checkUncheckedChunkEditRequestTexts`): requests on live draft chunks
 * whose proposer has an account. A request's text is written once, so its
 * wait is counted from `created_at`; `updated_at` moves when it is resolved.
 */
export function getChunkEditRequestTextCheckStatus(): Promise<QueuedTextCheckStatus> {
  return queuedTextCheckStatus({
    table: chunkEditRequests,
    population: chunkEditRequestCheckPopulation(),
    currentHash: chunkEditRequestTextHashSql(),
    checkHash: chunkEditRequests.contentCheckHash,
    verdict: chunkEditRequests.contentCheckVerdict,
    failedAt: chunkEditRequests.contentCheckFailedAt,
    writtenAt: chunkEditRequests.createdAt,
  });
}

/**
 * The member article text check's status (`checkUncheckedArticleTexts`):
 * published member articles whose author has an account. An article's wait
 * is counted from `updated_at`, which a save or a publish moves and a verdict
 * does not.
 */
export function getArticleTextCheckStatus(): Promise<QueuedTextCheckStatus> {
  return queuedTextCheckStatus({
    table: articles,
    population: articleCheckPopulation(),
    currentHash: articleTextHashSql(),
    checkHash: articles.contentCheckHash,
    verdict: articles.contentCheckVerdict,
    failedAt: articles.contentCheckFailedAt,
    writtenAt: articles.updatedAt,
  });
}
