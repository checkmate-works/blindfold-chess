import { type SQL, getTableName } from 'drizzle-orm';
import type { Table } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A `db.select()` stand-in: records the table, the where clause, and the
 * limit / offset of each query, and resolves to the rows queued next.
 */
const fake = vi.hoisted(() => {
  type Query = { table?: string; where?: unknown; limit?: number; offset?: number };
  const queries: Query[] = [];
  const rows: unknown[][] = [];

  const db = {
    select: () => {
      const query: Query = {};
      queries.push(query);
      const chain: Record<string, unknown> = {
        from: (t: unknown) => {
          query.table = getTableName(t as Table);
          return chain;
        },
        where: (w: unknown) => {
          query.where = w;
          return chain;
        },
        orderBy: () => chain,
        limit: (n: number) => {
          query.limit = n;
          return chain;
        },
        offset: (n: number) => {
          query.offset = n;
          return chain;
        },
        then: (resolve: (v: unknown) => unknown) => resolve(rows.shift() ?? []),
      };
      return chain;
    },
  };

  return {
    db,
    queries,
    returns(next: unknown[]) {
      rows.push(next);
    },
    reset() {
      queries.length = 0;
      rows.length = 0;
    },
  };
});

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return { ...(await actualDbSchema()), db: fake.db };
});

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ARTICLE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function render(where: unknown) {
  return new PgDialect().sqlToQuery(where as SQL);
}

const {
  listOwnMemberArticles,
  getOwnMemberArticle,
  listPublishedMemberArticlesByAuthor,
  countPublishedMemberArticlesByAuthor,
  getArticleByline,
} = await import('./member-article-queries');

beforeEach(() => {
  fake.reset();
});

describe('listOwnMemberArticles', () => {
  it("reads the user's member articles in every status", async () => {
    const updatedAt = new Date('2026-12-01');
    fake.returns([
      {
        id: ARTICLE_ID,
        slug: 's',
        title: 'T',
        status: 'removed',
        locale: 'ja',
        publishedAt: null,
        updatedAt,
      },
    ]);

    const result = await listOwnMemberArticles(USER_ID);

    expect(result).toEqual([
      {
        id: ARTICLE_ID,
        slug: 's',
        title: 'T',
        status: 'removed',
        locale: 'ja',
        publishedAt: null,
        updatedAt,
      },
    ]);
    const { sql, params } = render(fake.queries[0].where);
    expect(params).toEqual([USER_ID, 'member']);
    expect(sql).not.toContain('"status"');
  });
});

describe('getOwnMemberArticle', () => {
  it('returns the article with its body when the user wrote it', async () => {
    const contentJson = { type: 'doc', content: [] };
    fake.returns([
      {
        id: ARTICLE_ID,
        slug: 's',
        title: 'T',
        status: 'draft',
        locale: 'en',
        publishedAt: null,
        updatedAt: new Date(),
        contentJson,
      },
    ]);

    const result = await getOwnMemberArticle(ARTICLE_ID, USER_ID);

    expect(result).toMatchObject({ id: ARTICLE_ID, contentJson });
    expect(render(fake.queries[0].where).params).toEqual([ARTICLE_ID, USER_ID, 'member']);
  });

  it("is null for another member's or an editorial article (no row matches)", async () => {
    expect(await getOwnMemberArticle(ARTICLE_ID, USER_ID)).toBeNull();
  });

  it('is null for a malformed id without a query', async () => {
    expect(await getOwnMemberArticle('nope', USER_ID)).toBeNull();
    expect(fake.queries).toEqual([]);
  });
});

describe('listPublishedMemberArticlesByAuthor', () => {
  it("pages the author's publicly visible member articles", async () => {
    const publishedAt = new Date('2026-12-01');
    fake.returns([{ id: ARTICLE_ID, slug: 's', title: 'T', excerpt: null, publishedAt }]);

    const result = await listPublishedMemberArticlesByAuthor(USER_ID, 10, 20);

    expect(result).toEqual([{ id: ARTICLE_ID, slug: 's', title: 'T', excerpt: null, publishedAt }]);
    const [query] = fake.queries;
    expect(query).toMatchObject({ table: 'articles', limit: 10, offset: 20 });
    const { sql, params } = render(query.where);
    expect(sql).toContain('"articles"."published_at" is not null');
    expect(params).toEqual(['published', 'member', USER_ID]);
  });

  it("does not filter on the author's ban, which hides only the profile page", async () => {
    await listPublishedMemberArticlesByAuthor(USER_ID, 10, 0);

    expect(render(fake.queries[0].where).sql).not.toMatch(/banned/i);
  });
});

describe('countPublishedMemberArticlesByAuthor', () => {
  it('counts with the same visibility rule as the list', async () => {
    fake.returns([{ count: 3 }]);

    expect(await countPublishedMemberArticlesByAuthor(USER_ID)).toBe(3);
    expect(render(fake.queries[0].where).params).toEqual(['published', 'member', USER_ID]);
  });
});

describe('getArticleByline', () => {
  it('returns the author profile when it may be shown', async () => {
    const profile = { username: 'kasparov', displayName: 'Garry', avatarUrl: null };
    fake.returns([profile]);

    expect(await getArticleByline(USER_ID)).toEqual(profile);
    const [query] = fake.queries;
    expect(query.table).toBe('profiles');
    const { sql, params } = render(query.where);
    expect(sql).toContain('"profiles"."deleted_at" is null');
    expect(params).toEqual([USER_ID, 'public']);
  });

  it('is null for a deleted or private profile (no row matches)', async () => {
    expect(await getArticleByline(USER_ID)).toBeNull();
  });

  it('is null without a query when there is no author', async () => {
    expect(await getArticleByline(null)).toBeNull();
    expect(fake.queries).toEqual([]);
  });
});
