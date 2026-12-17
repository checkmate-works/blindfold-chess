import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAnonymousViewerHash as mockGetAnonymousViewerHash } from '@/lib/likes/__mocks__/visitor';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { isAnnouncementThreadVisibleTo } from './announcement-comments';
import {
  createAnnouncementStartingThreadEmpty,
  deleteAnnouncementWithReactions,
  getAnnouncementLikeCountsBySlug,
  getAnnouncementLikeMeta,
  toggleAnnouncementLike,
  updateAnnouncementPreservingReactions,
} from './announcement-likes';

// Runs only through `pnpm --filter web test:db`. Only the local Supabase is
// used, with isolated tables;
// queries below call the production helpers through a real Drizzle client.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// The signed-out "liked by me" reads the visitor cookie, which needs a
// Next.js request; by default the stub answers "no visitor cookie".
vi.mock('@/lib/likes/visitor');

const schemaName = `announcement_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});
const userId = randomUUID();
let en: string;
let ja: string;
const visitorHash = 'b'.repeat(64);
const toggle = (id: string, user = userId) =>
  toggleAnnouncementLike({
    slug: 'notice',
    displayedVariantId: id,
    actor: { kind: 'user', userId: user },
  });
const toggleAsVisitor = (id: string, hash = visitorHash) =>
  toggleAnnouncementLike({
    slug: 'notice',
    displayedVariantId: id,
    actor: { kind: 'visitor', visitorHash: hash },
  });

describe('announcement reactions in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE announcements (LIKE public.announcements INCLUDING ALL)`;
    await client`CREATE TABLE likes (LIKE public.likes INCLUDING ALL)`;
    await client`CREATE TABLE topic_posts (LIKE public.topic_posts INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    await client`TRUNCATE announcements, likes, topic_posts`;
    const rows = await client`
      INSERT INTO announcements (slug, title, content, locale, status, published_at)
      VALUES ('notice', 'Notice', 'Body', 'en', 'published', now()),
             ('notice', 'Notice', 'Body', 'ja', 'published', now()) RETURNING id`;
    [en, ja] = rows.map((r) => r.id);
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('counts readers across locales and unlikes from another locale', async () => {
    await toggle(en);
    await toggle(ja, randomUUID());
    expect(await getAnnouncementLikeMeta('notice', userId)).toEqual({
      likeCount: 2,
      likedByMe: true,
    });
    expect((await getAnnouncementLikeCountsBySlug(['notice'])).get('notice')).toBe(2);
    expect(await toggle(ja)).toEqual({ liked: false, likeCount: 1 });
  });

  it('serializes simultaneous toggles from different locales', async () => {
    const results = await Promise.all([toggle(en), toggle(ja)]);
    expect(results.map((r) => 'liked' in r && r.liked).sort()).toEqual([false, true]);
    expect(await client`SELECT * FROM likes`).toHaveLength(0);
  });

  it('counts legacy duplicates once, then preserves the reaction on deletion', async () => {
    await client`INSERT INTO likes (user_id, target_type, target_id)
      VALUES (${userId}, 'announcement', ${en}), (${userId}, 'announcement', ${ja})`;
    expect(await getAnnouncementLikeMeta('notice')).toEqual({ likeCount: 1, likedByMe: false });
    await deleteAnnouncementWithReactions(en);
    expect(await getAnnouncementLikeMeta('notice', userId)).toEqual({
      likeCount: 1,
      likedByMe: true,
    });
    await deleteAnnouncementWithReactions(ja);
    expect(await client`SELECT * FROM likes`).toHaveLength(0);
  });

  it('cannot leave an orphan when a toggle races deletion', async () => {
    await Promise.all([toggle(en), deleteAnnouncementWithReactions(en)]);
    const orphaned =
      await client`SELECT l.id FROM likes l LEFT JOIN announcements a ON a.id = l.target_id WHERE a.id IS NULL`;
    expect(orphaned).toHaveLength(0);
    expect(await toggle(en)).toEqual({ error: 'notFound' });
  });

  it('serializes deletion of the last two variants', async () => {
    await toggle(en);
    await Promise.all([deleteAnnouncementWithReactions(en), deleteAnnouncementWithReactions(ja)]);
    expect(await client`SELECT * FROM likes`).toHaveLength(0);
  });

  it('rolls back moved likes if deleting the variant fails', async () => {
    await toggle(en);
    await client`CREATE FUNCTION reject_delete() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN RAISE EXCEPTION ''test deletion failure''; END'`;
    await client`CREATE TRIGGER reject_delete BEFORE DELETE ON announcements FOR EACH ROW EXECUTE FUNCTION reject_delete()`;
    try {
      await expect(deleteAnnouncementWithReactions(en)).rejects.toThrow();
      expect(await client`SELECT target_id FROM likes`).toEqual([{ target_id: en }]);
      expect(await client`SELECT id FROM announcements`).toHaveLength(2);
    } finally {
      await client`DROP TRIGGER reject_delete ON announcements`;
      await client`DROP FUNCTION reject_delete()`;
    }
  });

  it('rejects stale published lookups and mismatched slugs', async () => {
    await client`UPDATE announcements SET status = 'draft' WHERE id = ${en}`;
    expect(await toggle(en)).toEqual({ error: 'notFound' });
    await client`UPDATE announcements SET slug = 'other' WHERE id = ${ja}`;
    expect(await toggle(ja)).toEqual({ error: 'notFound' });
    expect(await client`SELECT * FROM likes`).toHaveLength(0);
  });

  it('rejects a published variant that has no published_at', async () => {
    await client`UPDATE announcements SET published_at = NULL WHERE id = ${en}`;
    expect(await toggle(en)).toEqual({ error: 'notFound' });
    expect(await client`SELECT * FROM likes`).toHaveLength(0);
  });

  it('prevents moving translations into or out of a measured group', async () => {
    await toggle(en);
    expect(await updateAnnouncementPreservingReactions(ja, { slug: 'other' })).toHaveProperty(
      'error'
    );
    const [other] = await client`INSERT INTO announcements (slug, title, content, locale)
      VALUES ('other', 'Other', 'Body', 'es') RETURNING id`;
    expect(
      await updateAnnouncementPreservingReactions(other.id, { slug: 'notice' })
    ).toHaveProperty('error');
    expect(await updateAnnouncementPreservingReactions(en, { title: 'Edited' })).toBeNull();
  });

  it('preserves anonymised likes when moving to a sibling', async () => {
    await client`INSERT INTO likes (target_type, target_id) VALUES ('announcement', ${en}), ('announcement', ${ja})`;
    await deleteAnnouncementWithReactions(en);
    expect((await getAnnouncementLikeMeta('notice')).likeCount).toBe(2);
  });

  it('keeps one like per visitor across locales and unlikes from another locale', async () => {
    expect(await toggleAsVisitor(en)).toEqual({ liked: true, likeCount: 1 });
    expect(await toggleAsVisitor(ja)).toEqual({ liked: false, likeCount: 0 });
    expect(await client`SELECT * FROM likes`).toHaveLength(0);

    expect(await toggleAsVisitor(ja)).toEqual({ liked: true, likeCount: 1 });
    const rows = await client`SELECT user_id, visitor_hash, target_id FROM likes`;
    expect(rows).toEqual([{ user_id: null, visitor_hash: visitorHash, target_id: ja }]);
  });

  it('counts each visitor once alongside members', async () => {
    await toggle(en);
    await toggleAsVisitor(en);
    await toggleAsVisitor(ja, 'c'.repeat(64));
    expect(await getAnnouncementLikeMeta('notice', userId)).toEqual({
      likeCount: 3,
      likedByMe: true,
    });
    expect((await getAnnouncementLikeCountsBySlug(['notice'])).get('notice')).toBe(3);
  });

  it("reads a signed-out viewer's own like from their visitor cookie", async () => {
    await toggleAsVisitor(ja);
    expect(await getAnnouncementLikeMeta('notice')).toEqual({ likeCount: 1, likedByMe: false });

    mockGetAnonymousViewerHash.mockResolvedValueOnce(visitorHash);
    expect(await getAnnouncementLikeMeta('notice')).toEqual({ likeCount: 1, likedByMe: true });
    mockGetAnonymousViewerHash.mockResolvedValueOnce('c'.repeat(64));
    expect(await getAnnouncementLikeMeta('notice')).toEqual({ likeCount: 1, likedByMe: false });
  });

  it("drops a visitor's duplicate instead of failing when moving likes to a sibling", async () => {
    await client`INSERT INTO likes (visitor_hash, target_type, target_id)
      VALUES (${visitorHash}, 'announcement', ${en}), (${visitorHash}, 'announcement', ${ja}),
             (${'c'.repeat(64)}, 'announcement', ${en})`;
    await deleteAnnouncementWithReactions(en);
    const rows = await client`SELECT visitor_hash, target_id FROM likes ORDER BY visitor_hash`;
    expect(rows).toEqual([
      { visitor_hash: visitorHash, target_id: ja },
      { visitor_hash: 'c'.repeat(64), target_id: ja },
    ]);
  });

  describe('comment thread keyed by slug', () => {
    const comment = (slug = 'notice', deleted = false) =>
      client`INSERT INTO topic_posts (user_id, topic_type, topic_key, content, deleted_at)
        VALUES (${userId}, 'announcement', ${slug}, 'Thanks!',
                CASE WHEN ${deleted}::boolean THEN now() END)`;
    const liveComments = () =>
      client`SELECT id FROM topic_posts WHERE topic_key = 'notice' AND deleted_at IS NULL`;

    it('refuses to rename a slug out of, or into, a thread with live comments', async () => {
      await comment();
      expect(await updateAnnouncementPreservingReactions(ja, { slug: 'other' })).toEqual({
        error: 'Cannot change slug when either announcement has comments.',
      });
      const [other] = await client`INSERT INTO announcements (slug, title, content, locale)
        VALUES ('other', 'Other', 'Body', 'es') RETURNING id`;
      expect(await updateAnnouncementPreservingReactions(other.id, { slug: 'notice' })).toEqual({
        error: 'Cannot change slug when either announcement has comments.',
      });
      expect(await updateAnnouncementPreservingReactions(en, { title: 'Edited' })).toBeNull();
    });

    it('lets a slug change when its only comments were deleted', async () => {
      await comment('notice', true);
      expect(await updateAnnouncementPreservingReactions(ja, { slug: 'other' })).toBeNull();
    });

    it('keeps the thread while a variant survives and soft-deletes it with the last one', async () => {
      await comment();
      await comment('unrelated');
      await deleteAnnouncementWithReactions(en);
      expect(await liveComments()).toHaveLength(1);
      await deleteAnnouncementWithReactions(ja);
      expect(await liveComments()).toHaveLength(0);
      expect(await client`SELECT id FROM topic_posts WHERE topic_key = 'notice'`).toHaveLength(1);
      expect(
        await client`SELECT id FROM topic_posts WHERE topic_key = 'unrelated' AND deleted_at IS NULL`
      ).toHaveLength(1);
    });

    it('starts a reused slug with an empty thread, but not a new locale of a live notice', async () => {
      // A comment that committed after its notice was deleted: live, under a
      // slug no announcement owns.
      await comment('retired');
      await createAnnouncementStartingThreadEmpty({
        slug: 'retired',
        title: 'Reused',
        content: 'Body',
        locale: 'en',
      });
      expect(
        await client`SELECT id FROM topic_posts WHERE topic_key = 'retired' AND deleted_at IS NULL`
      ).toHaveLength(0);

      await comment();
      await createAnnouncementStartingThreadEmpty({
        slug: 'notice',
        title: 'Aviso',
        content: 'Body',
        locale: 'es',
      });
      expect(await liveComments()).toHaveLength(1);
    });

    it('shows the thread of a published notice, members-only ones to members only', async () => {
      expect(await isAnnouncementThreadVisibleTo('notice', null)).toBe(true);
      await client`UPDATE announcements SET visibility = 'members_only'`;
      expect(await isAnnouncementThreadVisibleTo('notice', null)).toBe(false);
      expect(await isAnnouncementThreadVisibleTo('notice', userId)).toBe(true);
      await client`UPDATE announcements SET visibility = 'public' WHERE id = ${ja}`;
      expect(await isAnnouncementThreadVisibleTo('notice', null)).toBe(true);
      await client`UPDATE announcements SET status = 'draft'`;
      expect(await isAnnouncementThreadVisibleTo('notice', userId)).toBe(false);
      expect(await isAnnouncementThreadVisibleTo('missing', userId)).toBe(false);
    });
  });
});
