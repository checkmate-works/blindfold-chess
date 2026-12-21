import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

// These policies are reapplied by migrate.ts on existing databases too.
// Removing CREATE alone would leave a previously deployed policy active.
const sql = readFileSync(
  join(__dirname, '../../../drizzle/supabase/storage_setup.sql'),
  'utf8'
).replace(/--[^\n]*/g, '');

const CREATE_POLICY = /CREATE\s+POLICY\s+"[^"]+"\s+ON\s+storage\.objects\s+([^;]+);/gi;

describe('Storage image validation boundary', () => {
  it('recognises a storage.objects policy statement', () => {
    // The file currently creates no policy at all, so the checks below loop
    // over nothing. This keeps them from passing only because the pattern
    // stopped matching the statement it is meant to find.
    const sample = `CREATE POLICY "x" ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');`;
    expect([...sample.matchAll(CREATE_POLICY)]).toHaveLength(1);
  });

  it('gives client roles no upload, replacement or delete policy', () => {
    const policies = [...sql.matchAll(CREATE_POLICY)];
    for (const [, body] of policies) {
      // Reads only: every write and delete goes through the server's
      // service-role client. An omitted FOR means ALL.
      expect(body).toMatch(/\bFOR\s+SELECT\b/i);
    }
  });

  it.each([
    'avatars_insert_own',
    'avatars_update_own',
    'avatars_delete_own',
    'avatars_select_public',
    'post_images_insert_own',
    'post_images_delete_own',
    'article_images_delete_admin',
    'article_images_select_public',
    'ad_creatives_delete_admin',
    'article_images_insert_admin',
    'article_images_update_admin',
    'ad_creatives_insert_admin',
    'ad_creatives_update_admin',
    'ad_creatives_select_public',
    'ad_creatives_delete_admin',
    'game_gifs_select_public',
  ])('withdraws the previously deployed %s policy', (name) => {
    expect(sql).toContain(`DROP POLICY IF EXISTS "${name}" ON storage.objects;`);
  });

  it.each(['avatars', 'post-images', 'game-gifs', 'article-images'])(
    'gives client roles no policy that lists the %s bucket',
    (bucket) => {
      // A public bucket serves a file by URL with no policy. A SELECT policy
      // on it adds LIST, which enumerates the member or game ids in the keys.
      // For article-images the keys start with the article id, and members'
      // drafts have images too, so LIST would expose unpublished articles.
      const policies = [...sql.matchAll(CREATE_POLICY)];
      for (const [, body] of policies) {
        expect(body).not.toContain(`'${bucket}'`);
      }
    }
  );
});
