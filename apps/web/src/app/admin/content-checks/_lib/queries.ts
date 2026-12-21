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
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import 'server-only';

import { UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS } from '@/lib/content/check-unchecked-post-texts';
import {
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
   * failed on them in the last `UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS` hours.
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
      .where(and(isNotNull(profiles.avatarUrl), isNull(profiles.deletedAt))),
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
  const backingOff = sql`${topicPosts.contentCheckFailedAt} >= now() - make_interval(hours => ${UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS})`;
  const queued = sql`(${topicPosts.contentCheckFailedAt} IS NULL OR ${topicPosts.contentCheckFailedAt} < now() - make_interval(hours => ${UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS}))`;
  const day = now.toISOString().slice(0, 10);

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
      .where(isNull(topicPosts.deletedAt)),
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
  const backingOff = sql`${profiles.bioCheckFailedAt} >= now() - make_interval(hours => ${UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS})`;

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
    .where(and(isNotNull(profiles.bio), isNull(profiles.deletedAt), isNull(profiles.bannedAt)));

  return {
    passed: row?.passed ?? 0,
    flagged: row?.flagged ?? 0,
    waiting: row?.waiting ?? 0,
    backingOff: row?.backingOff ?? 0,
  };
}
