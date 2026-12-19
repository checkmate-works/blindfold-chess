import { afterEach, describe, expect, it, vi } from 'vitest';

import { contentCheckMode, withTimeout } from './content-check-runtime';

afterEach(() => {
  vi.useRealTimers();
});

describe('contentCheckMode', () => {
  it.each([
    ['development', undefined, 'stub'],
    ['test', 'production', 'stub'],
    ['production', 'preview', 'stub'],
    ['production', 'development', 'stub'],
    ['production', 'production', 'service'],
    // A production build that does not say which environment it is in calls
    // the service: a stub must never pass content in production.
    ['production', undefined, 'service'],
    ['production', 'staging', 'service'],
  ])('NODE_ENV=%s with VERCEL_ENV=%s uses the %s', (nodeEnv, vercelEnv, expected) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('VERCEL_ENV', vercelEnv);
    expect(contentCheckMode()).toBe(expected);
  });
});

describe('withTimeout', () => {
  it('returns what the call resolves with and leaves no timer behind', async () => {
    vi.useFakeTimers();
    await expect(withTimeout(1_000, 'text check', async () => 'done')).resolves.toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects with the label once the limit passes, and aborts the signal', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const result = withTimeout(5_000, 'text check', (given) => {
      signal = given;
      return new Promise<never>(() => {});
    });
    const assertion = expect(result).rejects.toThrow('text check timed out after 5000 ms');

    await vi.advanceTimersByTimeAsync(4_999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await assertion;
    expect(signal?.aborted).toBe(true);
  });

  it('passes on the call’s own rejection', async () => {
    await expect(
      withTimeout(1_000, 'text check', async () => {
        throw new Error('service down');
      })
    ).rejects.toThrow('service down');
  });
});
