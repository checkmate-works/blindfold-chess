import { describe, expect, it } from 'vitest';

import { challengeAppPlatformOf } from './attempt-platform';

function request(platform?: string): Request {
  return new Request('https://example.test/api/mobile/v1/challenges', {
    method: 'POST',
    headers: platform === undefined ? {} : { 'X-App-Platform': platform },
  });
}

describe('challengeAppPlatformOf', () => {
  it.each(['ios', 'android'] as const)('reads %s from the header', (platform) => {
    expect(challengeAppPlatformOf(request(platform))).toBe(platform);
  });

  it('is app_unknown without the header, as app versions before 1.1.0 send none', () => {
    expect(challengeAppPlatformOf(request())).toBe('app_unknown');
  });

  it('is app_unknown, not web, for the react-native-web preview', () => {
    expect(challengeAppPlatformOf(request('web'))).toBe('app_unknown');
  });

  it.each(['', 'IOS', 'macos', 'untracked'])('is app_unknown for %j', (value) => {
    expect(challengeAppPlatformOf(request(value))).toBe('app_unknown');
  });
});
