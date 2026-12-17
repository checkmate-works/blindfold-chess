import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { clearAvatar, replaceAvatar } from '@/lib/users/avatar-update';

import { DELETE, POST } from './route';

vi.mock('@/lib/legal/terms-acceptance');
vi.mock('@/lib/mobile-api/auth');
// The real status map, so these tests pin the statuses the app sees; the
// database it would load alongside is stubbed because nothing here queries it.
vi.mock('@/lib/db', () => ({}));
vi.mock('@/lib/users/avatar-update', async (importActual) => ({
  REPLACE_AVATAR_ERROR_STATUS: (await importActual<typeof import('@/lib/users/avatar-update')>())
    .REPLACE_AVATAR_ERROR_STATUS,
  replaceAvatar: vi.fn(),
  clearAvatar: vi.fn(),
}));

const USER = { id: 'user-1' };
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

/** A jsdom `File` given the `arrayBuffer()` jsdom leaves out. */
function imageFile(bytes: Uint8Array, type: string): File {
  const file = new File([bytes as BlobPart], 'avatar', { type });
  if (typeof file.arrayBuffer !== 'function') {
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    Object.assign(file, { arrayBuffer: () => Promise.resolve(buffer) });
  }
  return file;
}

/**
 * A request whose `formData()` yields `file`. Under jsdom a real multipart
 * body does not round-trip into a `File` the gate accepts, so the method is
 * stubbed, as the web route's suite does.
 */
function uploadRequest(file?: File): Request {
  const form = { get: (name: string) => (name === 'file' ? (file ?? null) : null) };
  const request = new Request('https://example.test/api/mobile/v1/avatar', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
  });
  return Object.assign(request, { formData: () => Promise.resolve(form) });
}

describe('POST /api/mobile/v1/avatar', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({ ok: true, user: USER as never });
    vi.mocked(replaceAvatar).mockResolvedValue({ avatarUrl: 'https://cdn.test/a.webp?t=1' });
  });

  it('charges the web avatar upload budget', async () => {
    await POST(uploadRequest(imageFile(PNG_BYTES, 'image/png')));
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.uploadAvatar,
    });
  });

  it('stores a valid image and answers with its URL', async () => {
    const response = await POST(uploadRequest(imageFile(PNG_BYTES, 'image/png')));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ avatarUrl: 'https://cdn.test/a.webp?t=1' });
    expect(replaceAvatar).toHaveBeenCalledWith('user-1', expect.any(ArrayBuffer));
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns the auth failure untouched', async () => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });
    const response = await POST(uploadRequest());
    expect(response.status).toBe(401);
    expect(replaceAvatar).not.toHaveBeenCalled();
  });

  it('re-emits an upload-gate refusal with the mobile headers', async () => {
    const response = await POST(uploadRequest());
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'file_required' });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(replaceAvatar).not.toHaveBeenCalled();
  });

  it('refuses a file whose bytes do not match its declared type', async () => {
    const response = await POST(
      uploadRequest(imageFile(new Uint8Array([1, 2, 3, 4]), 'image/png'))
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_file_type' });
  });

  it('refuses with 403 and stores nothing until the current terms are accepted', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    const response = await POST(uploadRequest(imageFile(PNG_BYTES, 'image/png')));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith('user-1');
    expect(replaceAvatar).not.toHaveBeenCalled();
  });

  it.each([
    ['image_rejected', 400],
    ['check_unavailable', 503],
    ['rateLimited', 429],
  ] as const)('answers a refused upload %s with %i, like the web route', async (error, status) => {
    vi.mocked(replaceAvatar).mockResolvedValue({ error });
    const response = await POST(uploadRequest(imageFile(PNG_BYTES, 'image/png')));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('answers 500 when storage fails', async () => {
    vi.mocked(replaceAvatar).mockResolvedValue({ error: 'upload_failed' });
    const response = await POST(uploadRequest(imageFile(PNG_BYTES, 'image/png')));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'upload_failed' });
  });
});

describe('DELETE /api/mobile/v1/avatar', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({ ok: true, user: USER as never });
  });

  it('clears the avatar under the delete budget', async () => {
    const response = await DELETE(
      new Request('https://example.test/api/mobile/v1/avatar', { method: 'DELETE' })
    );
    expect(response.status).toBe(200);
    expect(clearAvatar).toHaveBeenCalledWith('user-1');
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.deleteAvatar,
    });
  });

  it('does not ask for the current terms, since clearing the avatar publishes nothing', async () => {
    const response = await DELETE(
      new Request('https://example.test/api/mobile/v1/avatar', { method: 'DELETE' })
    );
    expect(response.status).toBe(200);
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });
});
