import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { countConsentBannerEvent } from '@/lib/consent/count-consent-answer';

import { POST } from './route';

vi.mock('@sentry/nextjs');
vi.mock('@/lib/consent/count-consent-answer', () => ({ countConsentBannerEvent: vi.fn() }));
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
    vi.mocked(countConsentBannerEvent).mockClear();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['opt_in:granted', { regime: 'opt_in', event: 'granted' }],
    ['opt_in:shown', { regime: 'opt_in', event: 'shown' }],
    ['opt_out:denied', { regime: 'opt_out', event: 'denied' }],
    ['opt_out:shown', { regime: 'opt_out', event: 'shown' }],
    // What a page loaded before the regimes existed sends.
    ['granted', { regime: 'opt_in', event: 'granted' }],
    ['denied', { regime: 'opt_in', event: 'denied' }],
  ])('counts %s', async (body, event) => {
    const res = await POST(answer(body));

    expect(res.status).toBe(204);
    expect(vi.mocked(countConsentBannerEvent).mock.calls).toEqual([[event]]);
  });

  it.each(['maybe', 'shown', 'opt_in:maybe', 'elsewhere:granted', 'opt_in:granted:extra', ''])(
    'counts nothing for "%s"',
    async (body) => {
      const res = await POST(answer(body));

      expect(res.status).toBe(400);
      expect(countConsentBannerEvent).not.toHaveBeenCalled();
    }
  );

  it('counts nothing sent from another site', async () => {
    const res = await POST(answer('granted', 'https://elsewhere.test'));

    expect(res.status).toBe(403);
    expect(countConsentBannerEvent).not.toHaveBeenCalled();
  });
});
