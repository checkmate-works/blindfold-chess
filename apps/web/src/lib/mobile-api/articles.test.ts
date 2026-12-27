import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type EditorialArticleRow,
  getMobileArticle,
  toEditorialArticleBody,
  toMobileArticle,
} from './articles';

vi.mock('server-only', () => ({}));
/** What the editorial read and the member-article lookup answer, in that order of use. */
const selected = { editorial: [] as unknown[], member: [] as unknown[] };
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (condition: string) => {
          const rows = condition === 'member' ? selected.member : selected.editorial;
          return Object.assign(Promise.resolve(rows), { limit: async () => rows });
        },
      }),
    }),
  },
  articles: {},
}));
vi.mock('drizzle-orm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('drizzle-orm')>()),
  and: (...conditions: unknown[]) => conditions.at(-1),
  eq: () => undefined,
}));
vi.mock('@/lib/db/articles-visibility', () => ({
  publiclyVisibleEditorialArticle: () => 'editorial',
  publiclyVisibleMemberArticle: () => 'member',
}));

const full = (overrides: Partial<EditorialArticleRow>): EditorialArticleRow => ({
  slug: 'a',
  title: 'A',
  locale: 'en',
  pinnedAt: null,
  publishedAt: '2026-11-01T00:00:00.000Z',
  content: '# A\n\nBody',
  contentJson: null,
  contentFormat: 'markdown',
  ...overrides,
});

describe('toEditorialArticleBody', () => {
  it('sends the Markdown source of an article stored as Markdown', () => {
    expect(toEditorialArticleBody(full({}))).toEqual({ format: 'markdown', source: '# A\n\nBody' });
  });

  it('sends the block tree of an article written in the editor, images and links kept', () => {
    const body = toEditorialArticleBody(
      full({
        contentFormat: 'tiptap_json',
        contentJson: {
          type: 'doc',
          content: [{ type: 'image', attrs: { src: 'https://cdn.example/a.png' } }],
        },
      })
    );

    expect(body).toEqual({
      format: 'blocks',
      blocks: [{ type: 'image', alt: '', src: 'https://cdn.example/a.png' }],
    });
  });

  it('reads the plain text as Markdown when an editor article has no document', () => {
    expect(toEditorialArticleBody(full({ contentFormat: 'tiptap_json' }))).toEqual({
      format: 'markdown',
      source: '# A\n\nBody',
    });
  });
});

describe('toMobileArticle', () => {
  it("picks the reader's language and names the language it sent", () => {
    const rows = [full({ title: 'English' }), full({ title: '日本語', locale: 'ja' })];

    expect(toMobileArticle(rows, 'ja')).toMatchObject({ title: '日本語', locale: 'ja' });
    expect(toMobileArticle(rows, 'es')).toMatchObject({ title: 'English', locale: 'en' });
  });

  it('has nothing to show for no rows or a row without a publication time', () => {
    expect(toMobileArticle([], 'en')).toBeNull();
    expect(toMobileArticle([full({ publishedAt: null })], 'en')).toBeNull();
  });
});

describe('getMobileArticle', () => {
  beforeEach(() => {
    selected.editorial = [];
    selected.member = [];
  });

  it('answers the editorial article', async () => {
    selected.editorial = [full({ slug: 'openings' })];

    expect(await getMobileArticle('openings', 'en')).toMatchObject({
      slug: 'openings',
      body: { format: 'markdown' },
    });
  });

  it("says only that the slug is a member article's, sending nothing of it", async () => {
    selected.member = [{ id: 'm1' }];

    expect(await getMobileArticle('3f9a', 'en')).toBe('memberArticle');
  });

  it('answers null for a slug that names nothing published', async () => {
    expect(await getMobileArticle('nothing', 'en')).toBeNull();
  });
});
