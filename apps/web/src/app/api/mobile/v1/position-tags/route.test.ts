import { NextResponse } from 'next/server';

import { DEFAULT_LOCALE } from '@/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/auth');
vi.mock('@/lib/moderation/block');

const getAllAvailableThemes = vi.fn();
vi.mock('@/lib/themes/queries', () => ({
  getAllAvailableThemes: (...args: unknown[]) => getAllAvailableThemes(...args),
}));

const readMobileChunksByIds = vi.fn();
vi.mock('@/lib/mobile-api/chunks', () => ({
  readMobileChunksByIds: (...args: unknown[]) => readMobileChunksByIds(...args),
}));

const SHOWN = '11111111-1111-4111-8111-111111111111';
const HIDDEN = '22222222-2222-4222-8222-222222222222';
const THEME = { id: 't1', slug: 'pin', label: 'Pin', category: 'tactics', definition: null };

const get = (query = '') =>
  GET(
    new Request(`http://localhost/api/mobile/v1/position-tags${query}`, {
      headers: { Authorization: 'Bearer t' },
    })
  );

describe('GET /api/mobile/v1/position-tags', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    getAllAvailableThemes
      .mockReset()
      .mockResolvedValue([{ ...THEME, reading: null, previewFen: null, positions: [] }]);
    readMobileChunksByIds.mockReset().mockResolvedValue(new Map([[SHOWN, { id: SHOWN }]]));
  });

  it('answers the themes in the language asked for and the chunks that may be shown', async () => {
    const response = await get(`?locale=ja&chunkIds=${HIDDEN},${SHOWN}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ themes: [THEME], chunks: [{ id: SHOWN }] });
    expect(getAllAvailableThemes).toHaveBeenCalledWith('ja');
    expect(readMobileChunksByIds).toHaveBeenCalledWith('u1', [HIDDEN, SHOWN], []);
  });

  it('answers the default language and no chunks without a query', async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ themes: [THEME], chunks: [] });
    expect(getAllAvailableThemes).toHaveBeenCalledWith(DEFAULT_LOCALE);
  });

  it('answers 200 for malformed chunk ids, leaving them out', async () => {
    const response = await get(`?chunkIds=nope,${SHOWN}`);

    expect(response.status).toBe(200);
    expect(readMobileChunksByIds).toHaveBeenCalledWith('u1', [SHOWN], []);
  });

  it('answers the auth refusal and reads nothing without a valid token', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await get(`?chunkIds=${SHOWN}`);

    expect(response.status).toBe(401);
    expect(getAllAvailableThemes).not.toHaveBeenCalled();
    expect(readMobileChunksByIds).not.toHaveBeenCalled();
  });
});
