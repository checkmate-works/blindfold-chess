import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { countConsentAnswer } from '@/lib/consent/count-consent-answer';

import { POST } from './route';

vi.mock('@sentry/nextjs');
vi.mock('@/lib/consent/count-consent-answer', () => ({ countConsentAnswer: vi.fn() }));
vi.mock('@/app/admin/_lib/auth', () => ({ adminApiGuard: vi.fn() }));
vi.mock('@/lib/auth', () => ({ authenticateAndGuardApi: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: vi.fn() }));

const SITE = 'https://example.test';

function answer(body: string, origin = SITE): Request {
  return new Request(`${SITE}/api/consent`, { method: 'POST', headers: { origin }, body });
}

describe('POST /api/consent', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    vi.mocked(countConsentAnswer).mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(['granted', 'denied'])('counts %s', async (decision) => {
    const res = await POST(answer(decision));

    expect(res.status).toBe(204);
    expect(vi.mocked(countConsentAnswer).mock.calls).toEqual([[decision]]);
  });

  it('counts nothing that is not an answer', async () => {
    const res = await POST(answer('maybe'));

    expect(res.status).toBe(400);
    expect(countConsentAnswer).not.toHaveBeenCalled();
  });

  it('counts nothing sent from another site', async () => {
    const res = await POST(answer('granted', 'https://elsewhere.test'));

    expect(res.status).toBe(403);
    expect(countConsentAnswer).not.toHaveBeenCalled();
  });
});
