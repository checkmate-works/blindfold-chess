import { describe, expect, it } from 'vitest';

import { detectAppPlatform, detectBrowserAppPlatform } from './app-platform';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const IPAD_APP_MODE =
  'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('detectAppPlatform', () => {
  it('takes any iPhone or iPad browser for iOS', () => {
    expect(detectAppPlatform(IPHONE_SAFARI)).toBe('ios');
    expect(detectAppPlatform(IPHONE_CHROME)).toBe('ios');
    expect(detectAppPlatform(IPAD_APP_MODE)).toBe('ios');
  });

  it('takes an Android browser for Android', () => {
    expect(detectAppPlatform(ANDROID_CHROME)).toBe('android');
  });

  it('leaves desktops, and an iPad sending a Mac User-Agent, as other', () => {
    expect(detectAppPlatform(MAC_SAFARI)).toBe('other');
    expect(detectAppPlatform(WINDOWS_CHROME)).toBe('other');
  });

  it('treats a missing User-Agent as other', () => {
    expect(detectAppPlatform(null)).toBe('other');
    expect(detectAppPlatform('')).toBe('other');
  });
});

describe('detectBrowserAppPlatform', () => {
  it('takes a Mac User-Agent with a touch screen for an iPad', () => {
    expect(detectBrowserAppPlatform({ userAgent: MAC_SAFARI, maxTouchPoints: 5 })).toBe('ios');
  });

  it('leaves a real Mac, which reports no touch points, as other', () => {
    expect(detectBrowserAppPlatform({ userAgent: MAC_SAFARI, maxTouchPoints: 0 })).toBe('other');
    expect(detectBrowserAppPlatform({ userAgent: WINDOWS_CHROME, maxTouchPoints: 10 })).toBe(
      'other'
    );
  });

  it('agrees with the server-side check for phones', () => {
    expect(detectBrowserAppPlatform({ userAgent: IPHONE_SAFARI, maxTouchPoints: 5 })).toBe('ios');
    expect(detectBrowserAppPlatform({ userAgent: ANDROID_CHROME, maxTouchPoints: 5 })).toBe(
      'android'
    );
  });
});
