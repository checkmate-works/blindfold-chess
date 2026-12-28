import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ApiMutationGuard from '@/lib/api-mutation-guard';
import { captureError } from '@/lib/sentry/capture-error';

import { imageRouteCaller } from '../../../__test-support__/image-route-mocks';
import { POST } from './route';

/**
 * An upload that passed every check and reached Storage, but whose row could
 * not be written. The prelude and the image pipeline have suites of their own,
 * so both are doubles here.
 */

const ARTICLE_ID = 'article-00000000-0000-0000-0000-000000000001';
const STORAGE_PATH = `${ARTICLE_ID}/1.png`;

const { insertError, remove } = vi.hoisted(() => ({
  insertError: new Error('insert failed'),
  remove: vi.fn(async () => ({ error: null })),
}));

vi.mock('@/lib/sentry/capture-error');

vi.mock('@/lib/api-mutation-guard', () => ({
  guardAdminApiMutation: async () =>
    ({ userId: 'admin-1' }) satisfies Awaited<
      ReturnType<typeof ApiMutationGuard.guardAdminApiMutation>
    >,
  parseJsonBody: vi.fn(),
}));

vi.mock('@/lib/admin-images/validation', () => ({
  parseAdminImageUpload: async () => ({
    file: new File([], 'a.png', { type: 'image/png' }),
    buffer: new ArrayBuffer(0),
    formData: new FormData(),
  }),
}));

vi.mock('@/lib/admin-images/process-and-upload', () => ({
  processAndUploadAdminImage: async () => ({
    ok: true,
    storagePath: STORAGE_PATH,
    publicUrl: 'https://cdn.example/1.png',
    byteLength: 3,
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ storage: { from: () => ({ remove }) } }),
}));

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...(await actualDbSchema()),
    db: {
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => [{ id: ARTICLE_ID }] }) }),
      }),
      insert: () => ({
        values: () => ({
          returning: async () => {
            throw insertError;
          },
        }),
      }),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST when the image row cannot be written', () => {
  it('removes the stored file, answers 500 and reports the cause to Sentry', async () => {
    const response = await imageRouteCaller(Promise.resolve({ id: ARTICLE_ID }))(
      POST,
      new Request(`https://example.com/api/admin/articles/${ARTICLE_ID}/images`, { method: 'POST' })
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'insert_failed' });
    expect(remove).toHaveBeenCalledWith([STORAGE_PATH]);
    expect(captureError).toHaveBeenCalledExactlyOnceWith(
      insertError,
      expect.any(String),
      expect.objectContaining({ extra: { articleId: ARTICLE_ID, storagePath: STORAGE_PATH } })
    );
  });
});
