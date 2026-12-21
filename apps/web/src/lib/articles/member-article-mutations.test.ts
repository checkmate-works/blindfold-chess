import { type SQL, getTableName } from 'drizzle-orm';
import type { Table } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

/**
 * A stand-in for Drizzle's `db`: every query is recorded with its table and
 * the values it writes, and resolves to the next result queued for
 * `<operation>:<table>` (`[]` when none is). A queued `Error` rejects instead.
 * The transaction runs its callback against the same object, so writes inside
 * and outside one are recorded alike.
 */
const fake = vi.hoisted(() => {
  type Call = {
    op: 'select' | 'insert' | 'update' | 'delete';
    table?: string;
    values?: unknown;
    set?: Record<string, unknown>;
    where?: unknown;
  };
  const queued = new Map<string, unknown[]>();
  const calls: Call[] = [];
  const nameOf = (table: unknown) => getTableName(table as Table);

  function builder(op: Call['op'], table?: unknown) {
    const call: Call = { op, table: table ? nameOf(table) : undefined };
    calls.push(call);
    const chain: Record<string, unknown> = {
      from: (t: unknown) => {
        call.table = nameOf(t);
        return chain;
      },
      where: (w: unknown) => {
        call.where = w;
        return chain;
      },
      values: (v: unknown) => {
        call.values = v;
        return chain;
      },
      set: (v: Record<string, unknown>) => {
        call.set = v;
        return chain;
      },
      limit: () => chain,
      orderBy: () => chain,
      offset: () => chain,
      returning: () => chain,
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
        const queue = queued.get(`${op}:${call.table}`);
        const result = queue && queue.length > 0 ? queue.shift() : [];
        return (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)).then(
          resolve,
          reject
        );
      },
    };
    return chain;
  }

  const db = {
    select: () => builder('select'),
    insert: (table: unknown) => builder('insert', table),
    update: (table: unknown) => builder('update', table),
    delete: (table: unknown) => builder('delete', table),
    transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };

  return {
    db,
    calls,
    enqueue(key: string, ...results: unknown[]) {
      queued.set(key, [...(queued.get(key) ?? []), ...results]);
    },
    reset() {
      queued.clear();
      calls.length = 0;
    },
    callsTo(op: Call['op'], table: string) {
      return calls.filter((c) => c.op === op && c.table === table);
    },
  };
});

const mockRemoveStorage = vi.hoisted(() => vi.fn(async () => undefined));
const mockRevalidate = vi.hoisted(() => vi.fn());
const mockGenerateSlug = vi.hoisted(() => vi.fn());

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return { ...(await actualDbSchema()), db: fake.db };
});
vi.mock('@/lib/auth');
vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => ({ storage: {} })) }));
vi.mock('@/lib/supabase/remove-best-effort', () => ({
  removeStorageObjectsBestEffort: mockRemoveStorage,
}));
vi.mock('./revalidate', () => ({ revalidateMemberArticlePages: mockRevalidate }));
vi.mock('./slug', () => ({ generateMemberArticleSlug: mockGenerateSlug }));

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMIN_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ARTICLE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SLUG = '0123456789abcdef';
const OWN_IMAGE = 'https://project.supabase.co/storage/v1/object/public/article-images/c/1.webp';

const BODY = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Play e4.' }] }],
};
const BODY_WITH_IMAGE = {
  type: 'doc',
  content: [...BODY.content, { type: 'image', attrs: { src: OWN_IMAGE } }],
};

function articleRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ARTICLE_ID,
    slug: SLUG,
    title: 'My opening',
    status: 'draft',
    origin: 'member',
    authorId: USER_ID,
    publishedAt: null,
    contentJson: BODY,
    ...overrides,
  };
}

function givenArticle(overrides: Record<string, unknown> = {}) {
  fake.enqueue('select:articles', [articleRow(overrides)]);
}

function render(where: unknown) {
  return new PgDialect().sqlToQuery(where as SQL);
}

function uniqueViolation() {
  return Object.assign(new Error('duplicate key'), { code: '23505' });
}

const {
  createMemberArticle,
  updateMemberArticle,
  publishMemberArticle,
  unpublishMemberArticle,
  deleteMemberArticle,
  deleteMemberArticlesOfUser,
  removeMemberArticleByModerator,
} = await import('./member-article-mutations');

beforeEach(() => {
  fake.reset();
  mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
  mockGenerateSlug.mockReturnValue(SLUG);
  vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', USER_ID);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue(null);
});

describe('createMemberArticle', () => {
  const input = { title: '  My opening  ', contentJson: BODY, locale: 'en' };

  beforeEach(() => {
    fake.enqueue('insert:articles', [{ id: ARTICLE_ID }]);
  });

  it('inserts a member draft with a server-made slug and server-derived text', async () => {
    const result = await createMemberArticle(input);

    expect(result).toEqual({ success: true, id: ARTICLE_ID });
    const [insert] = fake.callsTo('insert', 'articles');
    expect(insert.values).toEqual({
      slug: SLUG,
      locale: 'en',
      title: 'My opening',
      contentJson: BODY,
      content: 'Play e4.',
      contentFormat: 'tiptap_json',
      excerpt: 'Play e4.',
      status: 'draft',
      origin: 'member',
      authorId: USER_ID,
      description: null,
      categoryId: null,
      icon: null,
      pinnedAt: null,
      publishedAt: null,
    });
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it('stores a null excerpt for an empty body', async () => {
    await createMemberArticle({ ...input, contentJson: { type: 'doc' } });

    expect(fake.callsTo('insert', 'articles')[0].values).toMatchObject({
      content: '',
      excerpt: null,
    });
  });

  it('cuts the excerpt to the first 160 characters of the plain text', async () => {
    const long = 'x'.repeat(200);
    await createMemberArticle({
      ...input,
      contentJson: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: long }] }],
      },
    });

    expect(fake.callsTo('insert', 'articles')[0].values).toMatchObject({
      excerpt: 'x'.repeat(160),
    });
  });

  it('propagates the guard error and writes nothing', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    expect(await createMemberArticle(input)).toEqual({ error: 'signInRequired' });
    expect(fake.calls).toEqual([]);
  });

  it('refuses a provisional member with profileRequired', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    expect(await createMemberArticle(input)).toEqual({ error: 'profileRequired' });
    expect(fake.calls).toEqual([]);
  });

  it('refuses a member who is not on the writer allow-list with notAvailable, before the terms', async () => {
    vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', OTHER_USER_ID);

    expect(await createMemberArticle(input)).toEqual({ error: 'notAvailable' });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(fake.calls).toEqual([]);
  });

  it('requires the current terms', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    expect(await createMemberArticle(input)).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(fake.calls).toEqual([]);
  });

  it('throws on an unsupported locale', async () => {
    await expect(createMemberArticle({ ...input, locale: '../admin' })).rejects.toThrow(
      'Unsupported locale'
    );
    expect(fake.calls).toEqual([]);
  });

  it.each([[''], ['   '], ['x'.repeat(121)], [42]])('refuses the title %j', async (title) => {
    expect(await createMemberArticle({ ...input, title: title as string })).toEqual({
      error: 'invalidTitle',
    });
    expect(fake.calls).toEqual([]);
  });

  it('accepts a title of exactly 120 characters', async () => {
    expect(await createMemberArticle({ ...input, title: 'x'.repeat(120) })).toMatchObject({
      success: true,
    });
  });

  it('refuses an image in a new article, which has no uploads yet', async () => {
    expect(await createMemberArticle({ ...input, contentJson: BODY_WITH_IMAGE })).toEqual({
      error: 'invalidContent',
    });
    expect(fake.calls).toEqual([]);
  });

  it('retries once with a new slug when the slug is already taken', async () => {
    fake.reset();
    fake.enqueue('insert:articles', uniqueViolation(), [{ id: ARTICLE_ID }]);
    mockGenerateSlug
      .mockReturnValueOnce('aaaaaaaaaaaaaaaa')
      .mockReturnValueOnce('bbbbbbbbbbbbbbbb');

    expect(await createMemberArticle(input)).toEqual({ success: true, id: ARTICLE_ID });
    const inserts = fake.callsTo('insert', 'articles');
    expect(inserts.map((c) => (c.values as { slug: string }).slug)).toEqual([
      'aaaaaaaaaaaaaaaa',
      'bbbbbbbbbbbbbbbb',
    ]);
  });

  it('gives up after the one retry', async () => {
    fake.reset();
    fake.enqueue('insert:articles', uniqueViolation(), uniqueViolation());

    await expect(createMemberArticle(input)).rejects.toThrow('duplicate key');
    expect(fake.callsTo('insert', 'articles')).toHaveLength(2);
  });

  it('does not retry an error other than a unique violation', async () => {
    fake.reset();
    fake.enqueue('insert:articles', new Error('connection lost'));

    await expect(createMemberArticle(input)).rejects.toThrow('connection lost');
    expect(fake.callsTo('insert', 'articles')).toHaveLength(1);
  });
});

describe('ownership checks shared by the author writes', () => {
  const writes = {
    updateMemberArticle: (id: string) =>
      updateMemberArticle(id, { title: 'Title', contentJson: BODY }),
    publishMemberArticle,
    unpublishMemberArticle,
    deleteMemberArticle,
  };

  it.each(Object.entries(writes))('%s: a missing article is notFound', async (_name, write) => {
    expect(await write(ARTICLE_ID)).toEqual({ error: 'notFound' });
  });

  it.each(Object.entries(writes))(
    '%s: an editorial article is notFound, so its id is not confirmed to exist',
    async (_name, write) => {
      givenArticle({ origin: 'editorial', authorId: null });
      expect(await write(ARTICLE_ID)).toEqual({ error: 'notFound' });
    }
  );

  it.each(Object.entries(writes))(
    "%s: another member's article is unauthorized",
    async (_name, write) => {
      givenArticle({ authorId: OTHER_USER_ID });
      expect(await write(ARTICLE_ID)).toEqual({ error: 'unauthorized' });
    }
  );

  it.each(Object.entries(writes))(
    '%s: a malformed id is notFound without a query',
    async (_name, write) => {
      expect(await write('not-a-uuid')).toEqual({ error: 'notFound' });
      expect(fake.calls).toEqual([]);
    }
  );

  it.each(['updateMemberArticle', 'publishMemberArticle', 'unpublishMemberArticle'] as const)(
    '%s: an article an admin removed is removedByModeration',
    async (name) => {
      givenArticle({ status: 'removed' });
      expect(await writes[name](ARTICLE_ID)).toEqual({ error: 'removedByModeration' });
      expect(fake.callsTo('update', 'articles')).toEqual([]);
    }
  );
});

describe('updateMemberArticle', () => {
  it('saves the title and the derived body columns', async () => {
    givenArticle();

    const result = await updateMemberArticle(ARTICLE_ID, { title: ' New ', contentJson: BODY });

    expect(result).toEqual({ success: true });
    const [update] = fake.callsTo('update', 'articles');
    expect(update.set).toMatchObject({
      title: 'New',
      contentJson: BODY,
      content: 'Play e4.',
      contentFormat: 'tiptap_json',
      excerpt: 'Play e4.',
    });
    expect(update.set?.updatedAt).toBeInstanceOf(Date);
    // Never touches what only creation or an admin sets.
    for (const fixed of ['slug', 'locale', 'origin', 'authorId', 'status', 'pinnedAt']) {
      expect(update.set).not.toHaveProperty(fixed);
    }
  });

  it('accepts an image uploaded to this article', async () => {
    givenArticle();
    fake.enqueue('select:article_images', [{ publicUrl: OWN_IMAGE }]);

    expect(
      await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY_WITH_IMAGE })
    ).toEqual({ success: true });
  });

  it('refuses an image that is not one of this article’s uploads', async () => {
    givenArticle();
    fake.enqueue('select:article_images', [{ publicUrl: 'https://elsewhere.example/1.webp' }]);

    expect(
      await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY_WITH_IMAGE })
    ).toEqual({ error: 'invalidContent' });
    expect(fake.callsTo('update', 'articles')).toEqual([]);
  });

  it('refuses an invalid title without writing', async () => {
    givenArticle();

    expect(await updateMemberArticle(ARTICLE_ID, { title: ' ', contentJson: BODY })).toEqual({
      error: 'invalidTitle',
    });
    expect(fake.callsTo('update', 'articles')).toEqual([]);
  });

  it('refuses a member taken off the allow-list with notAvailable', async () => {
    vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', '');

    expect(await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY })).toEqual({
      error: 'notAvailable',
    });
  });

  it('requires the current terms', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    expect(await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY })).toEqual({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
  });

  it('purges the public page when the article is published', async () => {
    givenArticle({ status: 'published', publishedAt: new Date() });

    await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY });

    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('leaves the public page alone for a draft', async () => {
    givenArticle();

    await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY });

    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it('guards the write itself against a takedown landing after the read', async () => {
    givenArticle();

    await updateMemberArticle(ARTICLE_ID, { title: 'T', contentJson: BODY });

    const { sql, params } = render(fake.callsTo('update', 'articles')[0].where);
    expect(sql).toContain('"articles"."status" <> $');
    expect(params).toContain('removed');
    expect(params).toContain(USER_ID);
  });
});

describe('publishMemberArticle', () => {
  it('on the first publish sets published_at, publishes, and announces it in the feed once', async () => {
    givenArticle();
    fake.enqueue('update:articles', [{ id: ARTICLE_ID }]);

    const result = await publishMemberArticle(ARTICLE_ID);

    expect(result).toEqual({ success: true, slug: SLUG });
    const [claimFirst, publish] = fake.callsTo('update', 'articles');
    expect(claimFirst.set?.publishedAt).toBeInstanceOf(Date);
    expect(render(claimFirst.where).sql).toContain('"articles"."published_at" is null');
    expect(publish.set).toEqual({ status: 'published' });
    expect(fake.callsTo('insert', 'feed_items').map((c) => c.values)).toEqual([
      { entityType: 'article', entityId: ARTICLE_ID, actorId: USER_ID, metadata: { slug: SLUG } },
    ]);
    expect(fake.db.transaction).toHaveBeenCalledTimes(1);
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('on a republish keeps published_at and writes no second feed row', async () => {
    givenArticle({ publishedAt: new Date('2026-01-01') });
    // The published_at IS NULL claim finds no row.
    fake.enqueue('update:articles', []);

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ success: true, slug: SLUG });
    expect(fake.callsTo('insert', 'feed_items')).toEqual([]);
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('refuses an empty body', async () => {
    givenArticle({ contentJson: { type: 'doc', content: [{ type: 'paragraph' }] } });

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ error: 'invalidContent' });
    expect(fake.callsTo('update', 'articles')).toEqual([]);
  });

  it('refuses an article whose body was never saved', async () => {
    givenArticle({ contentJson: null });

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ error: 'invalidContent' });
  });

  it('re-validates the stored body: an image whose upload is gone is refused', async () => {
    givenArticle({ contentJson: BODY_WITH_IMAGE });

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ error: 'invalidContent' });
  });

  it('re-validates the stored title', async () => {
    givenArticle({ title: 'x'.repeat(121) });

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ error: 'invalidTitle' });
  });

  it('refuses a member taken off the allow-list with notAvailable', async () => {
    vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', '');

    expect(await publishMemberArticle(ARTICLE_ID)).toEqual({ error: 'notAvailable' });
  });
});

describe('unpublishMemberArticle', () => {
  it('returns the article to draft and keeps published_at', async () => {
    givenArticle({ status: 'published', publishedAt: new Date('2026-01-01') });

    expect(await unpublishMemberArticle(ARTICLE_ID)).toEqual({ success: true });
    expect(fake.callsTo('update', 'articles').map((c) => c.set)).toEqual([{ status: 'draft' }]);
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('works for a member taken off the allow-list', async () => {
    vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', '');
    givenArticle({ status: 'published', publishedAt: new Date() });

    expect(await unpublishMemberArticle(ARTICLE_ID)).toEqual({ success: true });
  });

  it('requires the current terms', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    expect(await unpublishMemberArticle(ARTICLE_ID)).toEqual({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
  });
});

describe('deleteMemberArticle', () => {
  it('deletes the article and its feed rows, then removes its image files', async () => {
    givenArticle({ status: 'published', publishedAt: new Date() });
    fake.enqueue('select:article_images', [{ storagePath: `${ARTICLE_ID}/1.webp` }]);

    expect(await deleteMemberArticle(ARTICLE_ID)).toEqual({ success: true });

    const [feedDelete] = fake.callsTo('delete', 'feed_items');
    expect(render(feedDelete.where).params).toEqual(['article', ARTICLE_ID]);
    expect(fake.callsTo('delete', 'articles')).toHaveLength(1);
    expect(mockRemoveStorage).toHaveBeenCalledWith(
      expect.anything(),
      'article-images',
      [`${ARTICLE_ID}/1.webp`],
      expect.any(String),
      expect.any(Object)
    );
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('skips the storage call when the article has no images', async () => {
    givenArticle();

    await deleteMemberArticle(ARTICLE_ID);

    expect(mockRemoveStorage).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it('lets the author delete an article an admin removed', async () => {
    givenArticle({ status: 'removed' });

    expect(await deleteMemberArticle(ARTICLE_ID)).toEqual({ success: true });
    expect(fake.callsTo('delete', 'articles')).toHaveLength(1);
  });

  it('needs neither the writer allow-list nor the current terms', async () => {
    vi.stubEnv('MEMBER_ARTICLES_ALLOWED_USER_IDS', '');
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    givenArticle();

    expect(await deleteMemberArticle(ARTICLE_ID)).toEqual({ success: true });
  });
});

describe('deleteMemberArticlesOfUser', () => {
  it("with 'drafts' deletes only the user's draft member articles", async () => {
    fake.enqueue('select:articles', [{ id: ARTICLE_ID, slug: SLUG, status: 'draft' }]);

    await deleteMemberArticlesOfUser(USER_ID, 'drafts');

    const [select] = fake.callsTo('select', 'articles');
    expect(render(select.where).params).toEqual([USER_ID, 'member', 'draft']);
    expect(fake.callsTo('delete', 'articles')).toHaveLength(1);
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("with 'all' deletes every member article and purges the published ones' pages", async () => {
    fake.enqueue('select:articles', [
      { id: ARTICLE_ID, slug: SLUG, status: 'published' },
      { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', slug: 'fedcba9876543210', status: 'removed' },
    ]);

    await deleteMemberArticlesOfUser(USER_ID, 'all');

    const [select] = fake.callsTo('select', 'articles');
    expect(render(select.where).params).toEqual([USER_ID, 'member']);
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it('does nothing when there is nothing left, so a retry is harmless', async () => {
    await deleteMemberArticlesOfUser(USER_ID, 'all');

    expect(fake.db.transaction).not.toHaveBeenCalled();
    expect(fake.calls.filter((c) => c.op === 'delete')).toEqual([]);
  });

  it('does not authenticate, since the account deletion flow already has', async () => {
    await deleteMemberArticlesOfUser(USER_ID, 'drafts');

    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
  });
});

describe('removeMemberArticleByModerator', () => {
  const input = {
    articleId: ARTICLE_ID,
    actorId: ADMIN_ID,
    reason: 'Spam',
    ipAddress: '192.0.2.1',
  };

  it('sets the status to removed and writes the audit row in the same transaction', async () => {
    givenArticle({ status: 'published', publishedAt: new Date() });
    fake.enqueue('update:articles', [{ id: ARTICLE_ID }]);

    expect(await removeMemberArticleByModerator(input)).toEqual({ ok: true, slug: SLUG });

    expect(fake.callsTo('update', 'articles').map((c) => c.set)).toEqual([{ status: 'removed' }]);
    expect(fake.callsTo('insert', 'moderation_actions').map((c) => c.values)).toEqual([
      {
        actorId: ADMIN_ID,
        action: 'remove_article',
        targetType: 'article',
        targetId: ARTICLE_ID,
        reason: 'Spam',
        metadata: { slug: SLUG, title: 'My opening', authorId: USER_ID },
        ipAddress: '192.0.2.1',
      },
    ]);
    expect(fake.db.transaction).toHaveBeenCalledTimes(1);
    expect(mockRevalidate).toHaveBeenCalledWith(SLUG);
  });

  it.each([
    ['a missing article', null],
    ['an editorial article', { origin: 'editorial', authorId: null }],
    ['an article already removed', { status: 'removed' }],
  ])('answers notFound for %s and writes nothing', async (_label, overrides) => {
    if (overrides) givenArticle(overrides);

    expect(await removeMemberArticleByModerator(input)).toEqual({ ok: false, error: 'notFound' });
    expect(fake.calls.filter((c) => c.op !== 'select')).toEqual([]);
  });

  it('answers notFound without an audit row when another admin removed it first', async () => {
    givenArticle();
    fake.enqueue('update:articles', []);

    expect(await removeMemberArticleByModerator(input)).toEqual({ ok: false, error: 'notFound' });
    expect(fake.callsTo('insert', 'moderation_actions')).toEqual([]);
  });
});
