import { TIME_ZONE_HEADER } from '@blindfold-chess/features/streak';
import { describe, expect, it, vi } from 'vitest';

import { captureError } from '@/lib/sentry/capture-error';

import { mobileJson, mobilePreflight, withMobileErrors } from './response';

vi.mock('@/lib/sentry/capture-error');

describe('withMobileErrors', () => {
  it("passes the handler's response through and reports nothing", async () => {
    const response = await withMobileErrors('ping', async () => mobileJson({ ok: true }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('answers 503 temporarilyUnavailable for a throw and reports it, tagged with the route', async () => {
    const error = new Error('db down');

    const response = await withMobileErrors('challenges/finish', async () => {
      throw error;
    });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(captureError).toHaveBeenCalledOnce();
    expect(captureError).toHaveBeenCalledWith(error, '[mobile-api] challenges/finish', {
      tags: { feature: 'mobile-api', route: 'challenges/finish' },
    });
  });
});

it('allows the time-zone header sent by Expo Web in preflight responses', () => {
  const response = mobilePreflight();
  expect(response.status).toBe(204);
  expect(response.headers.get('Access-Control-Allow-Headers')?.split(', ')).toContain(
    TIME_ZONE_HEADER
  );
});
