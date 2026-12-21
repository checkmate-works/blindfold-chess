import { drizzle } from 'drizzle-orm/postgres-js';
import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { getAvatarCheckStatus, getBioTextCheckStatus, getPostTextCheckStatus } from './queries';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose tables copy the real ones (columns, defaults
// and CHECK constraints): the counts then cover only the rows this file
// writes, and the shared `public` tables are never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// Imported through the cron module for its retry constant; never called here.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const schemaName = `content_check_status_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** The SHA-256 (hex) of `text`, as Postgres computes it for a stored bio. */
const sha256Hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const AVATAR_BASE = 'https://example.test/storage/v1/object/public/avatars';

async function insertProfile(fields: {
  avatarUrl: string | null;
  checkUrl?: string | null;
  verdict?: 'passed' | 'flagged' | null;
  createdAt?: string;
  deleted?: boolean;
}): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO profiles (id, username, avatar_url, avatar_check_url, avatar_check_verdict,
                          created_at, deleted_at)
    VALUES (${id}, ${`u_${id.slice(0, 8)}`}, ${fields.avatarUrl}, ${fields.checkUrl ?? null},
            ${fields.verdict ?? null}, ${fields.createdAt ?? '2030-01-01T00:00:00Z'},
            ${fields.deleted ? new Date().toISOString() : null})
  `;
  return id;
}

async function insertPost(fields: {
  content: string;
  verdict?: 'passed' | 'flagged';
  /** Record the verdict against this text instead of the current one. */
  judgedText?: string;
  failedMinutesAgo?: number;
  updatedAt?: string;
  deleted?: boolean;
}): Promise<string> {
  const id = randomUUID();
  const judged = fields.verdict ? (fields.judgedText ?? fields.content) : null;
  await client`
    INSERT INTO topic_posts (id, topic_type, topic_key, content, content_check_hash,
                             content_check_verdict, content_check_failed_at, updated_at, deleted_at)
    VALUES (
      ${id}, 'position_puzzle', 'status-test', ${fields.content},
      CASE WHEN ${judged}::text IS NULL THEN NULL
           ELSE encode(sha256(convert_to(${judged}::text, 'UTF8')), 'hex') END,
      ${fields.verdict ?? null},
      CASE WHEN ${fields.failedMinutesAgo ?? null}::int IS NULL THEN NULL
           ELSE now() - make_interval(mins => ${fields.failedMinutesAgo ?? null}::int) END,
      ${fields.updatedAt ?? '2030-01-01T00:00:00Z'},
      ${fields.deleted ? new Date().toISOString() : null}
    )
  `;
  return id;
}

describe('content check status queries in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    await client`CREATE TABLE topic_posts (LIKE public.topic_posts INCLUDING ALL)`;
    await client`CREATE TABLE text_check_usage (LIKE public.text_check_usage INCLUDING ALL)`;
    await client`CREATE TABLE rate_limit_events (LIKE public.rate_limit_events INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE profiles, topic_posts, text_check_usage, rate_limit_events`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  describe('avatar check', () => {
    it('reports zeros and no waiting time when there is nothing', async () => {
      expect(await getAvatarCheckStatus()).toEqual({
        passed: 0,
        flagged: 0,
        waiting: 0,
        oldestWaitingSince: null,
        checksLast24h: 0,
      });
    });

    it('counts verdicts only for the current avatar of live members, and a replaced avatar as waiting', async () => {
      const passedUrl = `${AVATAR_BASE}/a/avatar.webp?t=1893456000000`;
      await insertProfile({ avatarUrl: passedUrl, checkUrl: passedUrl, verdict: 'passed' });
      const flaggedUrl = `${AVATAR_BASE}/b/avatar.webp?t=1893456000000`;
      await insertProfile({ avatarUrl: flaggedUrl, checkUrl: flaggedUrl, verdict: 'flagged' });
      // Passed once, then replaced: the old verdict no longer counts.
      await insertProfile({
        avatarUrl: `${AVATAR_BASE}/c/avatar.webp?t=1893459600000`,
        checkUrl: `${AVATAR_BASE}/c/avatar.webp?t=1893456000000`,
        verdict: 'passed',
      });
      await insertProfile({ avatarUrl: `${AVATAR_BASE}/d/avatar.webp?t=1893456000000` });
      // Neither of these counts at all.
      await insertProfile({ avatarUrl: null });
      await insertProfile({ avatarUrl: `${AVATAR_BASE}/e/avatar.webp?t=1`, deleted: true });

      expect(await getAvatarCheckStatus()).toMatchObject({ passed: 1, flagged: 1, waiting: 2 });
    });

    it('dates the oldest waiting avatar by its upload time, falling back to the profile creation for a URL without one', async () => {
      await insertProfile({
        avatarUrl: `${AVATAR_BASE}/a/avatar.webp?t=1893459600000`, // 2030-01-01T01:00:00Z
        createdAt: '2020-01-01T00:00:00Z',
      });
      await insertProfile({
        avatarUrl: 'https://lh3.example.test/photo.jpg',
        createdAt: '2030-01-01T00:30:00Z',
      });
      expect((await getAvatarCheckStatus()).oldestWaitingSince?.toISOString()).toBe(
        '2030-01-01T00:30:00.000Z'
      );

      await insertProfile({ avatarUrl: `${AVATAR_BASE}/c/avatar.webp?t=1893456000000` });
      expect((await getAvatarCheckStatus()).oldestWaitingSince?.toISOString()).toBe(
        '2030-01-01T00:00:00.000Z'
      );
    });

    it('counts the check_avatar events of the last 24 hours, and no other action', async () => {
      const userId = randomUUID();
      await client`
        INSERT INTO rate_limit_events (user_id, action, created_at) VALUES
          (${userId}, 'check_avatar', now() - interval '1 hour'),
          (${userId}, 'check_avatar', now() - interval '23 hours'),
          (${userId}, 'check_avatar', now() - interval '25 hours'),
          (${userId}, 'upload_avatar', now())
      `;
      expect((await getAvatarCheckStatus()).checksLast24h).toBe(2);
    });
  });

  describe('post text check', () => {
    const NOW = new Date('2030-01-02T12:00:00Z');

    it('reports zeros and today with no usage when there is nothing', async () => {
      expect(await getPostTextCheckStatus(NOW)).toEqual({
        passed: 0,
        flagged: 0,
        waiting: 0,
        backingOff: 0,
        oldestQueuedSince: null,
        today: { day: '2030-01-02', units: 0, halfNotifiedAt: null, exhaustedNotifiedAt: null },
      });
    });

    it('counts verdicts only for the current text of live posts, and an edited post as waiting', async () => {
      await insertPost({ content: 'fine', verdict: 'passed' });
      await insertPost({ content: 'rude', verdict: 'flagged' });
      await insertPost({ content: 'edited text', verdict: 'passed', judgedText: 'original' });
      await insertPost({ content: 'never checked' });
      await insertPost({ content: 'removed', deleted: true });

      expect(await getPostTextCheckStatus(NOW)).toMatchObject({
        passed: 1,
        flagged: 1,
        waiting: 2,
        backingOff: 0,
      });
    });

    it('counts a post that failed within the retry window as backing off and leaves it out of the oldest in the queue', async () => {
      await insertPost({
        content: 'failed just now',
        failedMinutesAgo: 5,
        updatedAt: '2030-01-01T00:00:00Z',
      });
      await insertPost({
        content: 'failed long ago',
        failedMinutesAgo: 7 * 60,
        updatedAt: '2030-01-01T02:00:00Z',
      });
      await insertPost({ content: 'new', updatedAt: '2030-01-01T03:00:00Z' });

      const status = await getPostTextCheckStatus(NOW);
      expect(status).toMatchObject({ waiting: 3, backingOff: 1 });
      expect(status.oldestQueuedSince?.toISOString()).toBe('2030-01-01T02:00:00.000Z');
    });

    it("reads today's (UTC) usage row and not another day's", async () => {
      await client`
        INSERT INTO text_check_usage (day, units, half_notified_at) VALUES
          ('2030-01-01', 6000, '2030-01-01T10:00:00Z'),
          ('2030-01-02', 3400, '2030-01-02T11:00:00Z')
      `;
      expect((await getPostTextCheckStatus(NOW)).today).toEqual({
        day: '2030-01-02',
        units: 3400,
        halfNotifiedAt: new Date('2030-01-02T11:00:00Z'),
        exhaustedNotifiedAt: null,
      });
    });
  });

  describe('bio text check', () => {
    async function insertBio(fields: {
      bio: string | null;
      verdict?: 'passed' | 'flagged';
      /** Record the verdict against this text instead of the current one. */
      judgedText?: string;
      failedMinutesAgo?: number;
      banned?: boolean;
      deleted?: boolean;
    }): Promise<void> {
      const id = randomUUID();
      await client`
        INSERT INTO profiles (id, username, bio, bio_check_verdict, bio_check_hash,
                              bio_check_failed_at, banned_at, deleted_at)
        VALUES (
          ${id}, ${`u_${id.slice(0, 8)}`}, ${fields.bio}, ${fields.verdict ?? null},
          ${fields.verdict ? sha256Hex(fields.judgedText ?? fields.bio ?? '') : null},
          ${fields.failedMinutesAgo === undefined ? null : new Date(Date.now() - fields.failedMinutesAgo * 60_000).toISOString()},
          ${fields.banned ? new Date().toISOString() : null},
          ${fields.deleted ? new Date().toISOString() : null}
        )
      `;
    }

    it('counts verdicts only for the current bio of live, unbanned members, and an edited bio as waiting', async () => {
      await insertBio({ bio: 'fine', verdict: 'passed' });
      await insertBio({ bio: 'rude', verdict: 'flagged' });
      await insertBio({ bio: 'edited bio', verdict: 'passed', judgedText: 'original' });
      await insertBio({ bio: 'never checked' });
      await insertBio({ bio: 'failed just now', failedMinutesAgo: 5 });
      await insertBio({ bio: null });
      await insertBio({ bio: 'banned', banned: true });
      await insertBio({ bio: 'removed', deleted: true });

      expect(await getBioTextCheckStatus()).toEqual({
        passed: 1,
        flagged: 1,
        waiting: 3,
        backingOff: 1,
      });
    });
  });
});
