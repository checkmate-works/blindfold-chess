import { describe, expect, it } from 'vitest';

import { isFetchNetworkFailure } from './fetch-network-failure';

describe('isFetchNetworkFailure', () => {
  it.each([
    'Load failed',
    'Failed to fetch',
    'network error',
    'NetworkError when attempting to fetch resource.',
  ])('recognises the browser network-failure TypeError %j', (message) => {
    expect(isFetchNetworkFailure(new TypeError(message))).toBe(true);
  });

  it('does not match a TypeError raised by code', () => {
    expect(
      isFetchNetworkFailure(new TypeError("Cannot read properties of undefined (reading 'x')"))
    ).toBe(false);
  });

  it('does not match the same text on an error that is not a TypeError', () => {
    expect(isFetchNetworkFailure(new Error('Load failed'))).toBe(false);
  });

  it('does not match a message that only contains the text', () => {
    expect(isFetchNetworkFailure(new TypeError('Load failed: something else'))).toBe(false);
  });

  it('does not match non-Error values', () => {
    expect(isFetchNetworkFailure('Load failed')).toBe(false);
    expect(isFetchNetworkFailure(undefined)).toBe(false);
  });
});
