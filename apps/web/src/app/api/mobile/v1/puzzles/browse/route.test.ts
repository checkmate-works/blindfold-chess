import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET as browseMemoryPositions } from '../../position-memory/browse/route';
import { GET as browsePuzzles } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

const listMobileProblemCatalog = vi.fn();
vi.mock('@/lib/mobile-api/problem-catalog', () => ({
  listMobileProblemCatalog: (...args: unknown[]) => listMobileProblemCatalog(...args),
}));

const PAGE = { problems: [], page: 2, hasMore: true };

describe.each([
  ['puzzles', 'puzzle', browsePuzzles],
  ['position-memory', 'memory', browseMemoryPositions],
] as const)('GET /api/mobile/v1/%s/browse', (path, kind, GET) => {
  const get = (query = '') =>
    GET(new Request(`http://localhost/api/mobile/v1/${path}/browse${query}`));

  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    listMobileProblemCatalog.mockReset().mockResolvedValue(PAGE);
  });

  it.each(['new', 'popular', 'active'])('answers the page in the order %s', async (sort) => {
    const response = await get(`?sort=${sort}&page=2`);

    expect(await response.json()).toEqual(PAGE);
    expect(listMobileProblemCatalog).toHaveBeenCalledWith('u1', kind, { sort, page: 2 });
  });

  it.each(['', '?sort=oldest&page=x'])(
    'reads %o as the first page, newest first',
    async (query) => {
      await get(query);
      expect(listMobileProblemCatalog).toHaveBeenCalledWith('u1', kind, { sort: 'new', page: 1 });
    }
  );

  it('lists nothing for a caller who is signed out or has no username', async () => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: 'unauthorized' }, { status: 401 }),
    });
    expect((await get()).status).toBe(401);

    userHasProfile.mockResolvedValue(false);
    const response = await get();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(listMobileProblemCatalog).not.toHaveBeenCalled();
  });
});
