import { NextResponse } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV } from '@/lib/articles/access';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { captureError } from '@/lib/sentry/capture-error';

import { POST } from './route';

const mocks = vi.hoisted(() => ({
  guard: vi.fn(),
  articleRows: vi.fn(),
  countRows: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  insertValues: vi.fn(),
  insert: vi.fn(),
  normalize: vi.fn(),
  bucket: vi.fn(),
}));

vi.mock('@/lib/api-mutation-guard', () => ({ guardApiMutation: mocks.guard }));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { uploadMemberArticleImage: {} } }));
vi.mock('@/lib/sentry/capture-error');
vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => {
    throw new Error('Session clients must not write images');
  },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => {
        mocks.bucket(bucket);
        return {
          upload: mocks.upload,
          remove: mocks.remove,
          getPublicUrl: (path: string) => ({
            data: { publicUrl: `https://storage.example.com/${bucket}/${path}` },
          }),
        };
      },
    },
  }),
}));
// The article lookup ends in `.limit(1)`; the image count ends at `.where()`.
vi.mock('@/lib/db', () => ({
  articles: { table: 'articles' },
  articleImages: { table: 'article_images' },
  db: {
    select: () => ({
      from: (table: { table: string }) => ({
        where: () =>
          table.table === 'articles'
            ? { limit: async () => mocks.articleRows() }
            : Promise.resolve(mocks.countRows()),
      }),
    }),
    insert: () => ({
      values: (values: unknown) => {
        mocks.insertValues(values);
        return { returning: mocks.insert };
      },
    }),
  },
}));
vi.mock('@/lib/post-images/sharp-helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/post-images/sharp-helpers')>()),
  probeImageDimensions: async () => ({ width: 100, height: 100 }),
  normalizePostImageBuffer: mocks.normalize,
}));

const userId = '11111111-1111-4111-8111-111111111111';
const articleId = '22222222-2222-4222-8222-222222222222';
const processed = Buffer.from('processed-webp');
const params = { params: Promise.resolve({ id: articleId }) };

const JPEG = [0xff, 0xd8, 0xff];

function request({ bytes = JPEG, type = 'image/jpeg' }: { bytes?: number[]; type?: string } = {}) {
  const file = new File([new Uint8Array(bytes)], 'image', { type });
  // jsdom's File lacks arrayBuffer; keep the real File identity and supply
  // the browser method so the route still exercises its signature check.
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => new Uint8Array(bytes).buffer,
  });
  const form = new FormData();
  form.set('file', file);
  return { headers: new Headers(), formData: async () => form } as Request;
}

function expectNothingStored() {
  expect(mocks.upload).not.toHaveBeenCalled();
  expect(mocks.insert).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv(MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV, userId);
  mocks.guard.mockResolvedValue({ user: { id: userId } });
  mocks.articleRows.mockReturnValue([{ status: 'draft' }]);
  mocks.countRows.mockReturnValue([{ count: 0 }]);
  mocks.normalize.mockResolvedValue(processed);
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.insert.mockImplementation(async () => [
    { id: 'image-id', ...mocks.insertValues.mock.calls[0][0] },
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/articles/[id]/images', () => {
  it('stores the re-encoded WebP under the article and returns the inserted row with its public URL', async () => {
    const response = await POST(request(), params);

    expect(response.status).toBe(201);
    expect(mocks.bucket).toHaveBeenCalledWith('article-images');
    const storagePath = mocks.upload.mock.calls[0][0];
    expect(storagePath).toMatch(new RegExp(`^${articleId}/[0-9a-f-]{36}\\.webp$`));
    expect(mocks.upload).toHaveBeenCalledWith(storagePath, processed, {
      contentType: 'image/webp',
      upsert: false,
    });
    const publicUrl = `https://storage.example.com/article-images/${storagePath}`;
    expect(mocks.insertValues).toHaveBeenCalledWith({
      articleId,
      storagePath,
      publicUrl,
      altText: null,
      contentType: 'image/webp',
      fileSize: processed.byteLength,
    });
    await expect(response.json()).resolves.toMatchObject({ id: 'image-id', publicUrl });
  });

  it('answers 401 to a signed-out caller before reading anything', async () => {
    mocks.guard.mockResolvedValue({
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    expect((await POST(request(), params)).status).toBe(401);
    expect(mocks.articleRows).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('refuses a member who has not accepted the current terms', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    expect((await POST(request(), params)).status).toBe(403);
    expect(mocks.articleRows).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('answers 403 not_available to a member who may not write member articles', async () => {
    vi.stubEnv(MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV, 'someone-else');

    const response = await POST(request(), params);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'not_available' });
    expect(mocks.articleRows).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('refuses an oversized body by its Content-Length before parsing it', async () => {
    const req = request();
    req.headers.set('content-length', String(2 * 2 * 1024 * 1024 + 1));

    expect((await POST(req, params)).status).toBe(413);
    expect(mocks.articleRows).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('answers 404 for an article that is not the caller’s own member article', async () => {
    // The lookup filters on id, origin = member and author = caller, so
    // someone else's article and an editorial article both come back empty.
    mocks.articleRows.mockReturnValue([]);

    const response = await POST(request(), params);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'article_not_found' });
    expectNothingStored();
  });

  it('answers 404 for a malformed article id without querying', async () => {
    const response = await POST(request(), { params: Promise.resolve({ id: 'not-a-uuid' }) });

    expect(response.status).toBe(404);
    expect(mocks.articleRows).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('answers 403 removed for an article an admin took down', async () => {
    mocks.articleRows.mockReturnValue([{ status: 'removed' }]);

    const response = await POST(request(), params);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'removed' });
    expectNothingStored();
  });

  it('answers 409 too_many_images once the article holds 20 images', async () => {
    mocks.countRows.mockReturnValue([{ count: 20 }]);

    const response = await POST(request(), params);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'too_many_images' });
    expectNothingStored();
  });

  it('accepts the twentieth image', async () => {
    mocks.countRows.mockReturnValue([{ count: 19 }]);

    expect((await POST(request(), params)).status).toBe(201);
  });

  it('refuses a type outside JPEG, PNG and WebP', async () => {
    const response = await POST(request({ type: 'image/gif' }), params);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: 'invalid_file_type' });
    expect(mocks.normalize).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('refuses bytes whose signature does not match the claimed type', async () => {
    const avif = [0, 0, 0, 24, 102, 116, 121, 112, 97, 118, 105, 102];

    const response = await POST(request({ bytes: avif }), params);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_file_type' });
    expect(mocks.normalize).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('refuses an empty file', async () => {
    expect((await POST(request({ bytes: [] }), params)).status).toBe(413);
    expectNothingStored();
  });

  it('removes the uploaded object when the row cannot be inserted', async () => {
    const insertError = new Error('connection reset');
    mocks.insert.mockRejectedValue(insertError);

    expect((await POST(request(), params)).status).toBe(500);
    expect(mocks.remove).toHaveBeenCalledWith([mocks.upload.mock.calls[0][0]]);
    expect(vi.mocked(captureError)).toHaveBeenCalledWith(
      insertError,
      '[member-article-images] insert_failed',
      expect.anything()
    );
  });

  it('reports a failed storage upload as a 500 without inserting a row', async () => {
    mocks.upload.mockResolvedValue({ error: new Error('bucket unavailable') });

    expect((await POST(request(), params)).status).toBe(500);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
