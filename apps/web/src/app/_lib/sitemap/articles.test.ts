import { SITE_URL } from '@/config';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockChain } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { publiclyVisibleEditorialArticle } from '@/lib/db/articles-visibility';

import { buildArticleEntries } from './articles';

type SitemapRow = {
  slug: string;
  locale: string;
  updatedAt: Date;
  publishedAt: Date | null;
};

const rows = vi.hoisted(() => ({ current: [] as SitemapRow[] }));

// The real sitemap query runs against a mocked `db`, so these tests see both
// the rows that come back and the condition the query filtered them by.
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { select: vi.fn() },
}));

vi.mock('@sentry/nextjs');

const { db } = await import('@/lib/db');
const mockSelect = vi.mocked(db.select);

let chain: Record<string, unknown>;

beforeEach(() => {
  rows.current = [];
  mockSelect.mockImplementation(() => {
    chain = mockChain(rows.current);
    return chain as unknown as ReturnType<typeof db.select>;
  });
});

describe('buildArticleEntries — lastModified', () => {
  const now = new Date('2026-01-01T00:00:00Z');

  const lastModifiedFor = async (row: SitemapRow) => {
    rows.current = [row];
    const entries = await buildArticleEntries(now);
    const entry = entries.find((e) => e.url === `${SITE_URL}/${row.locale}/articles/${row.slug}`);
    return entry?.lastModified;
  };

  it('uses updatedAt when it postdates publishedAt', async () => {
    const updatedAt = new Date('2024-03-01T09:00:00Z');
    expect(
      await lastModifiedFor({
        slug: 'edited',
        locale: 'en',
        updatedAt,
        publishedAt: new Date('2024-01-20T14:30:00Z'),
      })
    ).toEqual(updatedAt);
  });

  it('uses publishedAt when updatedAt predates it', async () => {
    const publishedAt = new Date('2024-01-20T14:30:00Z');
    expect(
      await lastModifiedFor({
        slug: 'saved-before-its-publication-date',
        locale: 'ja',
        updatedAt: new Date('2024-01-19T00:00:00Z'),
        publishedAt,
      })
    ).toEqual(publishedAt);
  });

  it('uses updatedAt when publishedAt is null', async () => {
    const updatedAt = new Date('2024-03-01T09:00:00Z');
    expect(
      await lastModifiedFor({ slug: 'undated', locale: 'en', updatedAt, publishedAt: null })
    ).toEqual(updatedAt);
  });
});

describe('buildArticleEntries — member articles', () => {
  const render = (condition: unknown) =>
    new PgDialect().sqlToQuery(condition as SQL).sql.replace(/\$\d+/g, '?');

  it('lists editorial articles only, never member articles', async () => {
    await buildArticleEntries(new Date('2026-01-01T00:00:00Z'));

    const where = (chain.where as ReturnType<typeof vi.fn>).mock.calls.at(-1)?.[0];
    expect(render(where)).toBe(render(publiclyVisibleEditorialArticle()));
    expect(render(where)).toContain('"articles"."origin"');
  });
});
