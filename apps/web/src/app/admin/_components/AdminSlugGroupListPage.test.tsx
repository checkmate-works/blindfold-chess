import { type SQL, sql } from 'drizzle-orm';
import { PgDialect, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAdminSlugGroupListPage } from './AdminSlugGroupListPage';

const mockDbExecute = vi.fn();

vi.mock('@/app/admin/_lib/auth', () => ({ requireAdminPage: vi.fn() }));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

vi.mock('@/lib/page-search-params', () => ({
  pageSearchParamsCache: { parse: async () => ({ page: 1 }) },
}));

vi.mock('@/lib/db', () => ({
  db: { execute: (...args: unknown[]) => mockDbExecute(...args) },
}));

vi.mock('@/app/[locale]/_components', () => ({
  PaginationNavView: () => null,
}));

const items = pgTable('items', {
  slug: varchar('slug').notNull(),
  title: text('title').notNull(),
  locale: varchar('locale').notNull(),
  kind: varchar('kind').notNull(),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').notNull(),
});

const dialect = new PgDialect();

/** The SQL text of each `db.execute` call, in call order: the count, then the page. */
function executedQueries(): string[] {
  return mockDbExecute.mock.calls.map(([query]) =>
    dialect.sqlToQuery(query as SQL).sql.replace(/\s+/g, ' ')
  );
}

async function renderPage(where?: SQL) {
  const Page = createAdminSlugGroupListPage({
    table: items,
    translationNamespace: 'Admin.itemsTable',
    basePath: '/admin/items',
    newButtonTranslationKey: 'newItem',
    emptyMessageKey: 'noItemsFound',
    where,
  });
  await Page({ searchParams: Promise.resolve({}) });
}

describe('createAdminSlugGroupListPage', () => {
  beforeEach(() => {
    mockDbExecute.mockReset();
    mockDbExecute.mockResolvedValueOnce([{ count: 0 }]).mockResolvedValueOnce([]);
  });

  it('filters both the slug count and the listed page by the given condition', async () => {
    await renderPage(sql`${items.kind} = ${'editorial'}`);

    const [countQuery, pageQuery] = executedQueries();
    expect(countQuery).toContain('FROM "items" WHERE "items"."kind" = $1');
    expect(pageQuery).toMatch(/FROM "items" WHERE "items"\."kind" = \$\d+ GROUP BY/);
  });

  it('lists every row of the table when no condition is given', async () => {
    await renderPage();

    const [countQuery, pageQuery] = executedQueries();
    expect(countQuery).not.toContain('WHERE');
    expect(pageQuery).not.toContain('WHERE');
  });
});
