import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { articleTextHashSql, articles } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  MOBILE_MEMBER_ARTICLES_PER_PAGE,
  getMobileMemberArticle,
  listMobileMemberArticlesByAuthor,
} from './member-articles';
import { getMobileOwnArticle, listMobileOwnArticles } from './own-articles';

// Runs only through `pnpm --filter web test:db`, against isolated tables in
// the local Supabase. The articles table is copied from `public` and given
// the text-check columns when the local database does not have them yet, so
// the suite does not depend on which migrations were applied there.
const state = vi.hoisted(() => ({ db: undefined as unknown, blockedIds: [] as string[] }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
// The reads of the member's own articles share this suite's tables; the
// writes they sit beside are the web's cores, which have their own tests.
vi.mock('@/lib/articles/member-article-mutations', () => ({}));
vi.mock('@/lib/articles/access', () => ({ canWriteMemberArticles: () => true }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_member_articles_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const viewer = randomUUID();
const author = randomUUID();

async function profile(
  id: string,
  username: string,
  extra: { visibility?: string; banned?: boolean; deleted?: boolean } = {}
): Promise<void> {
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at, deleted_at)
    VALUES (${id}, ${username}, ${extra.visibility ?? 'public'},
            ${extra.banned ? new Date().toISOString() : null}, ${extra.deleted ? new Date().toISOString() : null})`;
}

const BODY = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Read my site',
          marks: [{ type: 'link', attrs: { href: 'https://member.example' } }],
        },
      ],
    },
    { type: 'image', attrs: { src: 'https://storage.example/member.png' } },
  ],
};

let sequence = 0;

/** A published member article by `authorId`; its text passes the check unless `checked` is false. */
async function article(
  authorId: string | null,
  extra: {
    checked?: boolean | 'flagged';
    status?: string;
    published?: boolean;
    origin?: string;
    title?: string;
  } = {}
): Promise<{ id: string; slug: string }> {
  sequence += 1;
  const id = randomUUID();
  const slug = `slug${sequence}`;
  const origin = extra.origin ?? 'member';
  const publishedAt =
    extra.published === false ? null : new Date(Date.UTC(2026, 10, 1, 0, sequence)).toISOString();
  await client`
    INSERT INTO articles (id, slug, title, excerpt, content, content_json, content_format, locale,
                          status, published_at, author_id, origin)
    VALUES (${id}, ${slug}, ${extra.title ?? `Article ${sequence}`}, 'An excerpt', 'Read my site',
            ${JSON.stringify(BODY)}::jsonb, 'tiptap_json', 'en', ${extra.status ?? 'published'},
            ${publishedAt}, ${origin === 'member' ? authorId : null}, ${origin})`;
  if (extra.checked !== false) {
    await (state.db as ReturnType<typeof drizzle>)
      .update(articles)
      .set({
        contentCheckVerdict: extra.checked === 'flagged' ? 'flagged' : 'passed',
        contentCheckHash: articleTextHashSql(),
      })
      .where(eq(articles.id, id));
  }
  return { id, slug };
}

async function report(articleId: string, status: 'open' | 'dismissed' = 'open'): Promise<void> {
  await client`
    INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                                 status, resolved_at)
    VALUES (${viewer}, 'article', ${articleId}, 'spam', ${randomUUID()}, ${status},
            ${status === 'open' ? null : new Date().toISOString()})`;
}

const listedSlugs = async (authorId: string, page = 1) =>
  (await listMobileMemberArticlesByAuthor(viewer, authorId, page)).articles.map((a) => a.slug);

/** Whether both reads show the viewer the article: they must agree. */
async function shown(target: { slug: string }, authorId = author): Promise<boolean> {
  const [page, detail] = await Promise.all([
    listedSlugs(authorId),
    getMobileMemberArticle(viewer, target.slug),
  ]);
  expect(page.includes(target.slug)).toBe(detail !== undefined);
  return detail !== undefined;
}

describe('mobile member articles in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE articles (LIKE public.articles INCLUDING ALL)`;
    await client`
      ALTER TABLE articles
        ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
        ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
        ADD COLUMN IF NOT EXISTS content_check_categories text[],
        ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    await client`CREATE TABLE content_reports (LIKE public.content_reports INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE articles, profiles, content_reports`;
    state.blockedIds = [];
    await profile(viewer, 'viewer');
    await profile(author, 'author');
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("sends another member's checked article with its author, and no image or link of the body", async () => {
    const { id, slug } = await article(author, { title: 'On the Sicilian' });

    expect(await listMobileMemberArticlesByAuthor(viewer, author, 1)).toEqual({
      articles: [
        {
          slug,
          title: 'On the Sicilian',
          excerpt: 'An excerpt',
          publishedAt: expect.any(String),
          self: false,
          checked: true,
        },
      ],
      page: 1,
      hasMore: false,
    });
    const detail = await getMobileMemberArticle(viewer, slug);
    expect(detail).toMatchObject({
      id,
      slug,
      self: false,
      checked: true,
      author: { userId: author, username: 'author', displayName: null, avatarUrl: null },
      body: {
        format: 'blocks',
        blocks: [
          { type: 'paragraph', inline: [{ type: 'text', text: 'Read my site' }] },
          { type: 'omitted', kind: 'image' },
        ],
      },
    });
    expect(JSON.stringify(detail)).not.toMatch(/member\.example|storage\.example/);
  });

  it.each([
    ['never checked', { checked: false }],
    ['flagged by the check', { checked: 'flagged' }],
    ['a draft', { status: 'draft', published: false }],
    ['taken down by a moderator', { status: 'removed' }],
    ['published without a publication time', { published: false }],
  ] as const)("does not send another member's article that is %s", async (_label, extra) => {
    expect(await shown(await article(author, extra))).toBe(false);
  });

  it('stops sending an article saved since its check, until the new text passes', async () => {
    const target = await article(author);
    await client`UPDATE articles SET content = 'Rewritten' WHERE id = ${target.id}`;

    expect(await shown(target)).toBe(false);
  });

  it.each([
    ['whose profile is private', { visibility: 'private' }],
    ['who is suspended', { banned: true }],
    ['whose account is deleted', { deleted: true }],
  ] as const)('does not send the article of an author %s', async (_label, extra) => {
    const other = randomUUID();
    await profile(other, 'other', extra);

    expect(await shown(await article(other), other)).toBe(false);
  });

  it('does not send an article whose author is gone, which the web shows as anonymous', async () => {
    const target = await article(null);

    expect(await getMobileMemberArticle(viewer, target.slug)).toBeUndefined();
  });

  it('does not send the article of a member in a block relationship with the viewer', async () => {
    const target = await article(author);
    state.blockedIds = [author];

    expect(await shown(target)).toBe(false);
  });

  it('hides an article the viewer has an open report on, and shows it again once dismissed', async () => {
    const reported = await article(author);
    const dismissed = await article(author);
    await report(reported.id);
    await report(dismissed.id, 'dismissed');

    expect(await shown(reported)).toBe(false);
    expect(await shown(dismissed)).toBe(true);
  });

  it("sends the viewer's own published article before the check, marked unchecked and without an author", async () => {
    const mine = await article(viewer, { checked: false });
    const flagged = await article(viewer, { checked: 'flagged' });

    expect(await listMobileMemberArticlesByAuthor(viewer, viewer, 1)).toMatchObject({
      articles: [
        { slug: flagged.slug, self: true, checked: false },
        { slug: mine.slug, self: true, checked: false },
      ],
    });
    expect(await getMobileMemberArticle(viewer, mine.slug)).toMatchObject({
      self: true,
      checked: false,
      author: null,
      body: { blocks: [{ type: 'paragraph' }, { type: 'omitted', kind: 'image' }] },
    });
  });

  it.each([
    ['a draft', { status: 'draft', published: false }],
    ['taken down', { status: 'removed' }],
  ] as const)("does not send the viewer's own article that is %s", async (_label, extra) => {
    expect(await shown(await article(viewer, extra), viewer)).toBe(false);
  });

  it('never answers an editorial article, which the public read serves', async () => {
    const editorial = await article(null, { origin: 'editorial' });

    expect(await getMobileMemberArticle(viewer, editorial.slug)).toBeUndefined();
  });

  it("lists only the asked-for author's articles, newest first, a page at a time", async () => {
    const other = randomUUID();
    await profile(other, 'other');
    await article(other);
    const slugs: string[] = [];
    for (let i = 0; i < MOBILE_MEMBER_ARTICLES_PER_PAGE + 1; i += 1) {
      slugs.unshift((await article(author)).slug);
    }

    const first = await listMobileMemberArticlesByAuthor(viewer, author, 1);
    expect(first.articles.map((a) => a.slug)).toEqual(
      slugs.slice(0, MOBILE_MEMBER_ARTICLES_PER_PAGE)
    );
    expect(first.hasMore).toBe(true);
    expect(await listMobileMemberArticlesByAuthor(viewer, author, 2)).toEqual({
      articles: [expect.objectContaining({ slug: slugs.at(-1) })],
      page: 2,
      hasMore: false,
    });
    expect(await listMobileMemberArticlesByAuthor(viewer, author, 3)).toEqual({
      articles: [],
      page: 3,
      hasMore: false,
    });
  });

  describe("the member's own articles", () => {
    it("lists every status of theirs, most recently changed first, and nobody else's", async () => {
      const published = await article(viewer);
      const unchecked = await article(viewer, { checked: false });
      const draft = await article(viewer, { status: 'draft', published: false, checked: false });
      const removed = await article(viewer, { status: 'removed', checked: false });
      await article(author);
      await article(null, { origin: 'editorial' });
      const order = [published, unchecked, draft, removed];
      for (const [index, row] of order.entries()) {
        await client`UPDATE articles SET updated_at = ${new Date(Date.UTC(2026, 10, 2, 0, index)).toISOString()} WHERE id = ${row.id}`;
      }

      const own = await listMobileOwnArticles(viewer);

      expect(own.canWrite).toBe(true);
      expect(own.articles.map((a) => [a.id, a.status, a.checked])).toEqual([
        [removed.id, 'removed', false],
        [draft.id, 'draft', false],
        [unchecked.id, 'published', false],
        [published.id, 'published', true],
      ]);
      expect(own.articles[1].publishedAt).toBeNull();
    });

    it('hands out for editing only an article the member wrote', async () => {
      const mine = await article(viewer, { status: 'draft', published: false, checked: false });
      const theirs = await article(author);

      expect(await getMobileOwnArticle(viewer, mine.id)).toEqual(
        expect.objectContaining({ id: mine.id, status: 'draft' })
      );
      expect(await getMobileOwnArticle(viewer, theirs.id)).toBeNull();
      expect(await getMobileOwnArticle(viewer, 'not-an-id')).toBeNull();
    });

    it('offers no editor for a body with an image, and one for a body the app can write', async () => {
      const withImage = await article(viewer);
      const plain = await article(viewer);
      await client`UPDATE articles SET content_json = ${JSON.stringify({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
      })}::jsonb WHERE id = ${plain.id}`;

      expect((await getMobileOwnArticle(viewer, withImage.id))?.blocks).toBeNull();
      expect((await getMobileOwnArticle(viewer, plain.id))?.blocks).toEqual([
        { type: 'paragraph', inline: [{ type: 'text', text: 'Hello' }] },
      ]);
    });
  });
});
