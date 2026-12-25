import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkLongText, checkText } from '@/lib/content/text-check';
import { TEXT_CHECK_BATCH_SIZE, TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import {
  ARTICLE_TEXT_CHECK_BATCH_SIZE,
  checkArticleTextNow,
  checkUncheckedArticleTexts,
} from './check-unchecked-article-texts';

/**
 * The run against an in-memory `articles` table (`fake-check-queue.ts`). The
 * back-off, stopping and budget rules are `judgeTextQueue`'s and are covered
 * by the post job's tests; the splitting of a long text and its reservation
 * by `text-check.test.ts`.
 */

type ArticleRow = FakeCheckedRow & {
  authorId: string | null;
  origin: 'member' | 'editorial';
  status: 'draft' | 'published' | 'removed';
  publishedAt: Date | null;
  title: string;
  excerpt: string | null;
  content: string;
};

const judgedText = (article: ArticleRow): string =>
  `${article.title}\n${article.excerpt ?? ''}\n${article.content}`;

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<ArticleRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<ArticleRow>({
    idColumnSql: '"articles"."id"',
    judgedText: (article) => judgedText(article),
    inPopulation: (article) =>
      article.origin === 'member' &&
      article.status === 'published' &&
      article.publishedAt !== null &&
      article.publishedAt.getTime() <= Date.now() &&
      article.authorId !== null,
  });
  return { ...(await actualDbSchema()), db: fake.queue.db };
});

vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  checkLongText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error');
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkLongText);

function addArticle(id: string, overrides: Partial<ArticleRow> = {}): ArticleRow {
  const row: ArticleRow = {
    id,
    authorId: `author-of-${id}`,
    origin: 'member',
    status: 'published',
    publishedAt: new Date(Date.now() - 60_000),
    title: `title of ${id}`,
    excerpt: `excerpt of ${id}`,
    content: `body of ${id}`,
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    ...overrides,
  };
  queue().rows.push(row);
  return row;
}

const ARTICLE_TEXT_SQL = `("articles"."title" || E'\\n' || coalesce("articles"."excerpt", '') || E'\\n' || "articles"."content")`;
const ARTICLE_TEXT_HASH_SQL = `encode(sha256(convert_to(${ARTICLE_TEXT_SQL}, 'UTF8')), 'hex')`;

beforeEach(() => {
  queue().reset();
  check.mockReset();
  vi.mocked(checkText).mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
});

describe('checkUncheckedArticleTexts', () => {
  it('ends after the one query when no article is unchecked', async () => {
    const article = addArticle('checked');
    article.contentCheckHash = sha256Hex(judgedText(article));
    article.contentCheckVerdict = 'passed';

    expect(await checkUncheckedArticleTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the title, excerpt and body as one text with the long-text check, and records one verdict against the hash of the whole', async () => {
    const body = 'A paragraph.\n\n'.repeat(3_000);
    const row = addArticle('a1', {
      title: 'On the Najdorf',
      excerpt: 'A paragraph.',
      content: body,
    });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedArticleTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    // The whole text in one call: splitting it is the check's business, not the job's.
    expect(check.mock.calls).toEqual([[`On the Najdorf\nA paragraph.\n${body}`]]);
    expect(checkText).not.toHaveBeenCalled();
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex(`On the Najdorf\nA paragraph.\n${body}`),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    // The check columns, and `updated_at` set to itself: it is the article's "last modified" date.
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
      'updatedAt',
    ]);
    expect(queue().render(set.contentCheckHash)).toBe(ARTICLE_TEXT_HASH_SQL);
    expect(queue().render(set.updatedAt)).toBe('"articles"."updated_at"');
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('judges an article without an excerpt with an empty line in its place', async () => {
    addArticle('a1', { title: 'Title', excerpt: null, content: 'Body' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedArticleTexts();

    expect(check).toHaveBeenCalledWith('Title\n\nBody');
  });

  it('records flagged without taking the article down, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addArticle('a1', { title: 'something rude' });
    addArticle('a2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedArticleTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
      status: 'published',
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'article_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('article-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /a1|a2|rude|INSULTS|author/
    );
  });

  it('does not write the verdict when the article was saved while it was being judged', async () => {
    const row = addArticle('a1', { content: 'before' });
    check.mockImplementation(async () => {
      row.content = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1, passed: 0 });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('re-checks an article whose verdict was recorded for an earlier body', async () => {
    const row = addArticle('a1', { content: 'old body' });
    row.contentCheckHash = sha256Hex(judgedText(row));
    row.contentCheckVerdict = 'passed';
    row.content = 'new body';
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(row.contentCheckHash).toBe(sha256Hex(judgedText(row)));
  });

  it('marks an article the check failed on with the failure time, leaves updated_at alone, and warns with counts only', async () => {
    const row = addArticle('a1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = queue().updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(queue().render(set.updatedAt)).toBe('"articles"."updated_at"');
    expect(Sentry.captureMessage).toHaveBeenCalledWith('article-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('queues published member articles with an author whose verdict is not for the current text, oldest first', async () => {
    addArticle('published');
    addArticle('draft', { status: 'draft', publishedAt: null });
    addArticle('removed', { status: 'removed' });
    addArticle('editorial', { origin: 'editorial', authorId: null });
    addArticle('author-gone', { authorId: null });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedArticleTexts()).toMatchObject({ checked: 1 });

    const where = queue().selectWhere;
    expect(where).toContain('"articles"."origin" = ');
    expect(where).toContain('"articles"."status" = ');
    expect(where).toContain('"articles"."author_id" is not null');
    expect(where).toContain(
      `"articles"."content_check_hash" IS DISTINCT FROM ${ARTICLE_TEXT_HASH_SQL}`
    );
    expect(where).toMatch(
      /\("articles"\."content_check_failed_at" IS NULL OR "articles"\."content_check_failed_at" < now\(\) - make_interval\(hours => \$\d\)\)/
    );
    expect(queue().orderBy).toEqual(['"articles"."created_at" asc', '"articles"."id" asc']);
  });

  it(`takes at most ${ARTICLE_TEXT_CHECK_BATCH_SIZE} articles per run, fewer than the other jobs`, async () => {
    for (let i = 0; i < ARTICLE_TEXT_CHECK_BATCH_SIZE + 3; i++) addArticle(`a${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedArticleTexts();

    expect(ARTICLE_TEXT_CHECK_BATCH_SIZE).toBeLessThan(TEXT_CHECK_BATCH_SIZE);
    expect(queue().limit).toBe(ARTICLE_TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(ARTICLE_TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkArticleTextNow', () => {
  it('judges only the article it is given and records the verdict against its hash, as the cron would', async () => {
    const older = addArticle('older');
    const row = addArticle('written', { title: 'New', excerpt: 'Short', content: 'Body' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkArticleTextNow('written');

    expect(check.mock.calls).toEqual([['New\nShort\nBody']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('New\nShort\nBody'),
      contentCheckVerdict: 'passed',
    });
    expect(older.contentCheckVerdict).toBeNull();
    expect(queue().selectWhere).toMatch(/"articles"\."id" = \$\d/);
  });

  it("reads the article through the cron's queue condition, so a saved draft, a removed or editorial article, or one already judged costs nothing", async () => {
    addArticle('draft', { status: 'draft', publishedAt: null });
    addArticle('removed', { status: 'removed' });
    addArticle('editorial', { origin: 'editorial', authorId: null });
    const judged = addArticle('judged');
    judged.contentCheckHash = sha256Hex(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['draft', 'removed', 'editorial', 'judged']) await checkArticleTextNow(id);

    expect(check).not.toHaveBeenCalled();
  });

  it('records flagged with the same admin notification as the cron', async () => {
    const row = addArticle('a1', { title: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkArticleTextNow('a1');

    expect(row.contentCheckVerdict).toBe('flagged');
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'article_text_flagged' },
    ]);
  });

  it('marks the article with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addArticle('a1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkArticleTextNow('a1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addArticle('a1');
    queue().selectError = new Error('connection reset');

    await expect(checkArticleTextNow('a1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkArticleTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the article's text", async () => {
    addArticle('a1', { title: 'My secret title', content: 'My secret body' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: a1,My secret title\nx\nMy secret body')
    );

    await expect(checkArticleTextNow('a1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'a1' });
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});
