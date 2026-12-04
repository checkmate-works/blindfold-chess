import { describe, expect, it, vi } from 'vitest';

import { isExpoPushToken, isPushPlatform } from './tokens';

vi.mock('@/lib/db', () => ({ db: {}, pushTokens: {} }));

describe('isExpoPushToken', () => {
  it('accepts the shapes getExpoPushTokenAsync returns', () => {
    expect(isExpoPushToken('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
  });

  it('refuses anything else', () => {
    expect(isExpoPushToken('')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[]')).toBe(false);
    expect(isExpoPushToken('a-raw-apns-device-token')).toBe(false);
    expect(isExpoPushToken('ExponentPushToken[x] trailing')).toBe(false);
    expect(isExpoPushToken(`ExponentPushToken[${'x'.repeat(201)}]`)).toBe(false);
    expect(isExpoPushToken(null)).toBe(false);
  });
});

describe('isPushPlatform', () => {
  it('accepts the two native platforms only', () => {
    expect(isPushPlatform('ios')).toBe(true);
    expect(isPushPlatform('android')).toBe(true);
    expect(isPushPlatform('web')).toBe(false);
    expect(isPushPlatform(undefined)).toBe(false);
  });
});
