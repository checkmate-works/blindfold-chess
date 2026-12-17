import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

// These policies are reapplied by migrate.ts on existing databases too.
// Removing CREATE alone would leave a previously deployed policy active.
const sql = readFileSync(
  join(__dirname, '../../../drizzle/supabase/storage_setup.sql'),
  'utf8'
).replace(/--[^\n]*/g, '');

describe('Storage image validation boundary', () => {
  it('gives client roles no upload, replacement or delete policy', () => {
    const policies = [
      ...sql.matchAll(/CREATE\s+POLICY\s+"[^"]+"\s+ON\s+storage\.objects\s+([^;]+);/gi),
    ];
    expect(policies.length).toBeGreaterThan(0);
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

  it.each(['avatars', 'post-images', 'game-gifs'])(
    'gives client roles no policy that lists the %s bucket',
    (bucket) => {
      // A public bucket serves a file by URL with no policy. A SELECT policy
      // on it adds LIST, which enumerates the member or game ids in the keys.
      const policies = [
        ...sql.matchAll(/CREATE\s+POLICY\s+"[^"]+"\s+ON\s+storage\.objects\s+([^;]+);/gi),
      ];
      for (const [, body] of policies) {
        expect(body).not.toContain(`'${bucket}'`);
      }
    }
  );
});
