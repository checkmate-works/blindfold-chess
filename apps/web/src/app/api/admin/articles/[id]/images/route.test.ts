import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkRateLimit } from '@/lib/security/rate-limit';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { adminUserId, imageRouteCaller } from '../../../__test-support__/image-route-mocks';
import { DELETE, POST } from './route';

/**
 * The mutation prelude both handlers run before touching an article: origin
 * check, admin check, and — on POST only — the per-admin upload budget.
 *
 * Everything past it (Sharp, Storage, the insert) is covered by the modules it
 * delegates to; what has no coverage of its own is the order and the response
 * codes, which is what a caller sees when it is rejected. The asymmetry these
 * pin down is deliberate and easy to "tidy" away: DELETE is not rate limited,
 * and the origin check runs before authentication so a cross-site request is
 * refused without a database round trip.
 */

const mockIsValidOrigin = vi.fn(() => true);
const mockUserRoleRows = vi.fn<() => unknown[]>(() => [{ role: 'admin' }]);
const mockArticleRows = vi.fn<() => unknown[]>(() => []);
const mockInsertedValues = vi.fn<(values: { altText: unknown }) => void>();

vi.mock('@/lib/csrf', () => ({
  isValidOrigin: () => mockIsValidOrigin(),
}));

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/db', async () => {
  const { adminImageRouteDbMock } = await import('../../../__test-support__/image-route-mocks');

  const mock = await adminImageRouteDbMock(() => ({
    userRoleRows: mockUserRoleRows,
    resourceRows: mockArticleRows,
  }));
  return {
    ...mock,
    db: {
      ...mock.db,
      insert: () => ({
        values: (values: { altText: unknown }) => {
          mockInsertedValues(values);
          return { returning: async () => [values] };
        },
      }),
    },
  };
});

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));

// Sharp and Storage: an accepted image always reaches the bucket here.
vi.mock('@/lib/admin-images/process-and-upload', () => ({
  processAndUploadAdminImage: async () => ({
    ok: true,
    storagePath: 'path.png',
    publicUrl: 'https://example.com/path.png',
    byteLength: 8,
  }),
}));

const articleId = 'article-00000000-0000-0000-0000-000000000001';
const params = Promise.resolve({ id: articleId });

function request(method: 'POST' | 'DELETE', body?: string): Request {
  return new Request(`https://example.com/api/admin/articles/${articleId}/images`, {
    method,
    body,
  });
}

const call = imageRouteCaller(params);

beforeEach(() => {
  vi.clearAllMocks();
  mockIsValidOrigin.mockReturnValue(true);
  mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
  mockUserRoleRows.mockReturnValue([{ role: 'admin' }]);
  mockArticleRows.mockReturnValue([]);
  // `clearAllMocks` drops recorded calls but keeps an implementation a test
  // installed, so the limiter's default verdict has to be restored by hand.
  vi.mocked(checkRateLimit).mockResolvedValue({ success: true });
});

describe.each([
  { name: 'POST', handler: POST, makeRequest: () => request('POST') },
  { name: 'DELETE', handler: DELETE, makeRequest: () => request('DELETE', 'not json') },
])('$name mutation prelude', ({ handler, makeRequest }) => {
  it('rejects a request from another origin without consulting the database', async () => {
    mockIsValidOrigin.mockReturnValue(false);

    const response = await call(handler, makeRequest());

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'forbidden' });
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller as unauthorized', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const response = await call(handler, makeRequest());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'unauthorized' });
  });

  it('rejects a signed-in non-admin as unauthorized', async () => {
    mockUserRoleRows.mockReturnValue([{ role: 'user' }]);

    const response = await call(handler, makeRequest());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'unauthorized' });
  });
});

describe('POST', () => {
  it('charges the article-image upload budget against the admin', async () => {
    await call(POST, request('POST'));

    const { RATE_LIMITS } = await import('@/lib/security/rate-limit');
    expect(checkRateLimit).toHaveBeenCalledWith(adminUserId, RATE_LIMITS.uploadArticleImage);
  });

  it('answers 429 once that budget is spent', async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({ error: 'rateLimited' });

    const response = await call(POST, request('POST'));

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({ error: 'rateLimited' });
  });

  it('lets an admin within budget through to the article lookup', async () => {
    const response = await call(POST, request('POST'));

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: 'article_not_found' });
  });
});

describe('the alt text stored with an uploaded image', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  async function upload(altText: string | File): Promise<unknown> {
    mockArticleRows.mockReturnValue([{ id: articleId }]);
    const body = new FormData();
    // jsdom's File cannot be read back.
    const file = new File([PNG], 'board.png', { type: 'image/png' });
    body.set('file', Object.assign(file, { arrayBuffer: async () => PNG.buffer }));
    body.set('altText', altText);

    const response = await call(
      POST,
      Object.assign(request('POST'), { formData: async () => body })
    );

    expect(response.status).toBe(201);
    return mockInsertedValues.mock.calls[0]?.[0]?.altText;
  }

  it('is cut to the 255 characters its column holds', async () => {
    expect(await upload('x'.repeat(256))).toBe('x'.repeat(255));
  });

  it('is kept as it is when it fits, and is none when empty or not a text', async () => {
    expect(await upload('A knight on f3')).toBe('A knight on f3');
    mockInsertedValues.mockClear();
    expect(await upload('')).toBeNull();
    mockInsertedValues.mockClear();
    expect(await upload(new File(['x'], 'alt.txt'))).toBeNull();
  });
});

describe('DELETE', () => {
  it('does not charge the upload budget', async () => {
    await call(DELETE, request('DELETE', 'not json'));

    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it('lets an admin through to the request body', async () => {
    const response = await call(DELETE, request('DELETE', 'not json'));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'invalid_body' });
  });
});
