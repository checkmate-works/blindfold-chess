import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkLongText } from '@/lib/content/text-check';
import { articleTextPassedSql, articles } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { checkArticleTextNow, checkUncheckedArticleTexts } from './check-unchecked-article-texts';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose tables copy the real ones (columns, defaults
// and CHECK constraints): the run's queue then holds only the rows this file
// writes, and the shared `public` tables are never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  checkLongText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const check = vi.mocked(checkLongText);

const schemaName = `article_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** A fixed write time, to see that recording a verdict does not move `updated_at`. */
const WRITTEN_AT = '2030-01-01T00:00:00.000Z';

async function insertArticle(
  title: string,
  content: string,
  createdAt: string,
  fields: {
    origin?: 'member' | 'editorial';
    status?: 'draft' | 'published' | 'removed';
    authorId?: string | null;
  } = {}
): Promise<string> {
  const id = randomUUID();
  const origin = fields.origin ?? 'member';
  const status = fields.status ?? 'published';
  const authorId =
    fields.authorId === undefined ? (origin === 'member' ? randomUUID() : null) : fields.authorId;
  await client`
    INSERT INTO articles (id, slug, title, excerpt, content, content_format, locale, status,
                          published_at, author_id, origin, created_at, updated_at)
    VALUES (${id}, ${`article-${id}`}, ${title}, ${content.slice(0, 160)}, ${content},
            'tiptap_json', 'en', ${status}, ${status === 'draft' ? null : WRITTEN_AT}, ${authorId},
            ${origin}, ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

async function readArticle(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, status, updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved,
           encode(sha256(convert_to(
             title || E'\\n' || coalesce(excerpt, '') || E'\\n' || content, 'UTF8')), 'hex')
             AS current_hash
    FROM articles WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: articleTextPassedSql() })
    .from(articles)
    .where(eq(articles.id, id));
  return row!.passed;
}

describe('member article text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE articles (LIKE public.articles INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE articles, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes published member articles with an author oldest first, and records the hash of the title, excerpt and body it judged without moving updated_at', async () => {
    const newer = await insertArticle('newer article', 'rude body', '2030-01-01T00:00:02Z');
    const older = await insertArticle('古い記事', '本文です。', '2030-01-01T00:00:01Z');
    const skipped = [
      await insertArticle('a draft', 'body', '2030-01-01T00:00:00Z', { status: 'draft' }),
      await insertArticle('taken down', 'body', '2030-01-01T00:00:00Z', { status: 'removed' }),
      await insertArticle('editorial', 'body', '2030-01-01T00:00:00Z', { origin: 'editorial' }),
      await insertArticle('author gone', 'body', '2030-01-01T00:00:00Z', { authorId: null }),
    ];
    check.mockImplementation(async (text) =>
      text.startsWith('newer article')
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedArticleTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual([
      '古い記事\n本文です。\n本文です。',
      'newer article\nrude body\nrude body',
    ]);
    const olderRow = await readArticle(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    expect(olderRow.updated_at_unmoved).toBe(true);
    const newerRow = await readArticle(newer);
    expect(newerRow).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      status: 'published',
    });
    expect(newerRow.updated_at_unmoved).toBe(true);
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'article_text_flagged', target_id: null },
    ]);
    for (const id of skipped) {
      expect((await readArticle(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('hands a 50,000-character body to the check whole and binds the one verdict to the hash of all of it', async () => {
    const body = 'あ'.repeat(50_000);
    const id = await insertArticle('long', body, '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });

    await checkArticleTextNow(id);

    expect(check.mock.calls).toEqual([[`long\n${body.slice(0, 160)}\n${body}`]]);
    expect(await passed(id)).toBe(true);

    // An edit at the very end of the body makes the whole article unchecked.
    await client`UPDATE articles SET content = content || '!' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);
  });

  it('judges a draft only once it is published, and a saved edit of a published article again', async () => {
    const id = await insertArticle('a draft', 'first body', '2030-01-01T00:00:00Z', {
      status: 'draft',
    });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkArticleTextNow(id);
    expect(check).not.toHaveBeenCalled();

    await client`UPDATE articles SET status = 'published', published_at = now() WHERE id = ${id}`;
    await checkArticleTextNow(id);
    expect(check).toHaveBeenCalledTimes(1);
    expect(await passed(id)).toBe(true);

    await client`UPDATE articles SET content = 'second body' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);
    await checkArticleTextNow(id);
    expect(check).toHaveBeenCalledTimes(2);
    expect(await passed(id)).toBe(true);
  });

  it('writes nothing to an article that was saved while it was being judged', async () => {
    const id = await insertArticle('before', 'body', '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE articles SET title = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1, passed: 0 });
    const row = await readArticle(id);
    expect(row.content_check_hash).toBeNull();
    expect(row.content_check_verdict).toBeNull();
  });

  it('marks an article the check failed on, without moving updated_at, and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertArticle('rejected every time', 'body', '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readArticle(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
