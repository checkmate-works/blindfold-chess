import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The route runs the real `blockUser` over a `db` double that keeps the
 * block pairs, so "blocked twice" meets the state the first request left, as
 * the unique constraint makes it. Follow deletes are counted; reads (the
 * target lookup, the list) return `selectRows`.
 */
const fake = vi.hoisted(() => ({
  blocks: new Set<string>(),
  followDeletes: 0,
  selectRows: [] as unknown[],
  tables: {} as { userFollows?: unknown },
}));

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  fake.tables.userFollows = schema.userFollows;
  const { mockChain } = await import('@/lib/db/__test-support__/query-chain');
  const db = {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
    insert: () => ({
      values: (v: { blockerId: string; blockedId: string }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            const pair = `${v.blockerId}>${v.blockedId}`;
            if (fake.blocks.has(pair)) return [];
            fake.blocks.add(pair);
            return [{ id: pair }];
          },
        }),
      }),
    }),
    delete: (table: unknown) => ({
      where: async () => {
        if (table === fake.tables.userFollows) fake.followDeletes += 1;
      },
    }),
    select: () => mockChain(fake.selectRows),
  };
  return { ...schema, db };
});

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleBlock: { action: 'block' } } }));

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const logActivityEvent = vi.fn();
vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => logActivityEvent(...args),
}));

// Imported after the mocks: the auth double loads the real auth module for
// its token parser, which imports `@/lib/db`, and a static import would run
// the `@/lib/db` factory before `actualDbSchema` is initialised.
const { authorizeMobileRequest } = await import('@/lib/mobile-api/__mocks__/auth');
const { GET, POST } = await import('./route');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const post = (body: unknown) =>
  POST(
    new Request('https://example.test/api/mobile/v1/blocks', {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );

beforeEach(() => {
  fake.blocks = new Set();
  fake.followDeletes = 0;
  fake.selectRows = [{ id: OTHER }];
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: ME } });
  userHasProfile.mockReset().mockResolvedValue(true);
  logActivityEvent.mockReset();
});

describe('POST /api/mobile/v1/blocks', () => {
  it('blocks the member with the web block rate limit', async () => {
    const response = await post({ userId: OTHER });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ blocked: true });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(fake.blocks.has(`${ME}>${OTHER}`)).toBe(true);
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'block' },
    });
  });

  it('answers 200 the second time too, severing follows and logging only the first time', async () => {
    const first = await post({ userId: OTHER });
    const second = await post({ userId: OTHER });

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await second.json()).toEqual({ blocked: true });
    expect(fake.followDeletes).toBe(1);
    expect(logActivityEvent).toHaveBeenCalledTimes(1);
    expect(logActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: ME, action: 'block', targetId: OTHER })
    );
  });

  it('answers 403 profileRequired to a member with no username', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await post({ userId: OTHER });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(fake.blocks.size).toBe(0);
  });

  it.each([{}, { userId: 42 }, { userId: 'not-a-uuid' }, 'not json'])(
    'answers 400 invalidInput to %j',
    async (body) => {
      const response = await post(body);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalidInput' });
      expect(fake.blocks.size).toBe(0);
    }
  );

  it('answers 422 cannotBlockSelf when the member names themselves, in any case', async () => {
    for (const userId of [ME, ME.toUpperCase()]) {
      const response = await post({ userId });

      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ error: 'cannotBlockSelf' });
    }
    expect(fake.blocks.size).toBe(0);
  });

  it('answers 404 userNotFound for a member who does not exist or is deleted', async () => {
    fake.selectRows = [];

    const response = await post({ userId: OTHER });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'userNotFound' });
    expect(fake.blocks.size).toBe(0);
  });

  it('passes the auth failure through untouched, a spent rate limit included', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'rateLimited' }, { status: 429 }),
    });

    const response = await post({ userId: OTHER });

    expect(response.status).toBe(429);
    expect(userHasProfile).not.toHaveBeenCalled();
    expect(fake.blocks.size).toBe(0);
  });
});

describe('GET /api/mobile/v1/blocks', () => {
  it('lists the blocked members with the time as ISO 8601', async () => {
    fake.selectRows = [
      {
        userId: OTHER,
        username: 'other',
        displayName: null,
        blockedAt: new Date('2026-12-01T10:00:00Z'),
      },
    ];

    const response = await GET(
      new Request('https://example.test/api/mobile/v1/blocks', {
        headers: { Authorization: 'Bearer t' },
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      blocks: [
        {
          userId: OTHER,
          username: 'other',
          displayName: null,
          blockedAt: '2026-12-01T10:00:00.000Z',
        },
      ],
    });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request));
  });

  it('passes the auth failure through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await GET(new Request('https://example.test/api/mobile/v1/blocks'));

    expect(response.status).toBe(401);
  });
});
