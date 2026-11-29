import { vi } from 'vitest';

/**
 * `captureError` as a bare spy.
 *
 * Opt in with a bare `vi.mock('@/lib/sentry/capture-error')`, then import the
 * spy from the real path and assert on it: `vi.mocked(captureError)`. Nothing
 * is logged or sent to Sentry, and `clearMocks` in the vitest config resets
 * the call history between tests.
 */
export const captureError = vi.fn();
