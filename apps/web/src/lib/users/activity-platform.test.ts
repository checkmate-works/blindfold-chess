import { headers } from 'next/headers';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activityPlatformOf, currentActivityPlatform } from './activity-platform';

vi.mock('next/headers', () => ({ headers: vi.fn() }));

describe('activityPlatformOf', () => {
  it.each(['ios', 'android'] as const)('takes %s from the app header', (platform) => {
    expect(activityPlatformOf(new Headers({ 'X-App-Platform': platform }))).toBe(platform);
  });

  it('is the web for a request with neither the app header nor a bearer token', () => {
    expect(activityPlatformOf(new Headers({ cookie: 'session=1' }))).toBe('web');
  });

  it('is the app, platform unknown, for a bearer token without the header', () => {
    expect(activityPlatformOf(new Headers({ Authorization: 'Bearer token' }))).toBe('app_unknown');
  });

  it("does not take the app's browser preview for the web", () => {
    expect(activityPlatformOf(new Headers({ 'X-App-Platform': 'web' }))).toBe('app_unknown');
  });
});

describe('currentActivityPlatform', () => {
  beforeEach(() => {
    vi.mocked(headers).mockReset();
  });

  it('reads the current request', async () => {
    vi.mocked(headers).mockResolvedValue(new Headers({ 'X-App-Platform': 'ios' }) as never);
    await expect(currentActivityPlatform()).resolves.toBe('ios');
  });

  it('is null outside a request, where headers() throws', async () => {
    vi.mocked(headers).mockRejectedValue(new Error('outside a request scope'));
    await expect(currentActivityPlatform()).resolves.toBeNull();
  });
});
