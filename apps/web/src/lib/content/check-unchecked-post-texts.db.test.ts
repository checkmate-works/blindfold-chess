import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { topicPostContentPassedSql, topicPosts } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { checkUncheckedPostTexts } from './check-unchecked-post-texts';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose `topic_posts` copies the real table (columns,
// defaults and CHECK constraints): the run's queue then holds only the rows
// this file writes, and the shared `public.topic_posts` is never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// The verdicts are this file's to choose; the check itself has its own tests.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const check = vi.mocked(checkText);

const schemaName = `post_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const UPDATED_AT = '2030-01-01T00:00:00.000Z';

async function insertPost(content: string, createdAt: string): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO topic_posts (id, topic_type, topic_key, content, created_at, updated_at)
    VALUES (${id}, 'position_puzzle', 'text-check-test', ${content}, ${createdAt}, ${UPDATED_AT})
  `;
  return id;
}

async function readPost(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, updated_at,
           encode(sha256(convert_to(content, 'UTF8')), 'hex') AS current_hash
    FROM topic_posts WHERE id = ${id}
  `;
  return row!;
}

/** Marks `id` as having failed the check `minutesAgo` minutes before now. */
async function failedMinutesAgo(id: string, minutesAgo: number): Promise<void> {
  await client`
    UPDATE topic_posts
    SET content_check_failed_at = now() - make_interval(mins => ${minutesAgo})
    WHERE id = ${id}
  `;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: topicPostContentPassedSql() })
    .from(topicPosts)
    .where(eq(topicPosts.id, id));
  return row!.passed;
}

describe('post text check cron in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE topic_posts (LIKE public.topic_posts INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE topic_posts`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes unchecked live posts oldest first, records the hash of the judged text, and leaves updated_at alone', async () => {
    const newer = await insertPost('newer post', '2030-01-01T00:00:02Z');
    const older = await insertPost('older post — 日本語も', '2030-01-01T00:00:01Z');
    const deleted = await insertPost('deleted post', '2030-01-01T00:00:00Z');
    await client`UPDATE topic_posts SET deleted_at = now() WHERE id = ${deleted}`;
    check.mockImplementation(async (text) =>
      text === 'newer post'
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual(['older post — 日本語も', 'newer post']);
    const olderRow = await readPost(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    expect(new Date(olderRow.updated_at).toISOString()).toBe(UPDATED_AT);
    expect(await readPost(newer)).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
    });
    // The flagged verdict brought one notification for the admin inbox, with
    // nothing on it that points at the post or its author.
    expect(
      await client`SELECT kind, urgency, target_id, dedupe_key FROM admin_notifications`
    ).toEqual([
      { kind: 'post_text_flagged', urgency: 'action', target_id: null, dedupe_key: null },
    ]);
    expect((await readPost(deleted)).content_check_verdict).toBeNull();
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('leaves a judged post out of the next run', async () => {
    await insertPost('judged once', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedPostTexts();
    check.mockClear();

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(check).not.toHaveBeenCalled();
  });

  it('stores the categories a post was flagged for, and clears them when its edited text passes', async () => {
    const id = await insertPost('rude', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedPostTexts();
    expect((await readPost(id)).content_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE topic_posts SET content = 'polite' WHERE id = ${id}`;
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedPostTexts();
    expect(await readPost(id)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
  });

  it('puts an edited post back in the queue, and its earlier pass no longer counts', async () => {
    const id = await insertPost('original text', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedPostTexts();
    expect(await passed(id)).toBe(true);

    await client`UPDATE topic_posts SET content = 'edited text' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);

    check.mockClear();
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });
    expect(await checkUncheckedPostTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith('edited text');
    const row = await readPost(id);
    expect(row.content_check_verdict).toBe('flagged');
    expect(row.content_check_hash).toBe(row.current_hash);
  });

  it('writes nothing to a post whose text changed while it was being judged', async () => {
    const id = await insertPost('before', '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE topic_posts SET content = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 1,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    const row = await readPost(id);
    expect(row.content_check_hash).toBeNull();
    expect(row.content_check_verdict).toBeNull();
    // SQL NULL, not false, for a row with no verdict: excluded all the same
    // when the predicate is used in a WHERE clause.
    expect(await passed(id)).toBeNull();
  });

  it('marks a post the check failed on without moving updated_at, and keeps it out of the queue for six hours', async () => {
    const id = await insertPost('rejected every time', '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedPostTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readPost(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(Date.now() - new Date(row.content_check_failed_at).getTime()).toBeLessThan(60_000);
    expect(row.content_check_verdict).toBeNull();
    expect(new Date(row.updated_at).toISOString()).toBe(UPDATED_AT);

    check.mockClear();
    expect(await checkUncheckedPostTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });

  it('leaves a post that failed under six hours ago out of the queue, and takes one that failed longer ago', async () => {
    const recent = await insertPost('failed recently', '2030-01-01T00:00:00Z');
    const earlier = await insertPost('failed earlier', '2030-01-01T00:00:01Z');
    await failedMinutesAgo(recent, 6 * 60 - 5);
    await failedMinutesAgo(earlier, 6 * 60 + 5);
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check.mock.calls.map(([text]) => text)).toEqual(['failed earlier']);
    expect((await readPost(recent)).content_check_verdict).toBeNull();
  });

  it('clears the failure mark when it writes a verdict, leaving updated_at alone', async () => {
    const id = await insertPost('failed once', '2030-01-01T00:00:00Z');
    await failedMinutesAgo(id, 7 * 60);
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedPostTexts();

    const row = await readPost(id);
    expect(row.content_check_verdict).toBe('passed');
    expect(row.content_check_failed_at).toBeNull();
    expect(new Date(row.updated_at).toISOString()).toBe(UPDATED_AT);
  });
});
