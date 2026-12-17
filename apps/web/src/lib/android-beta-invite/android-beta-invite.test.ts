import { beforeEach, describe, expect, it } from 'vitest';

import {
  ANDROID_BETA_INVITE_KEY,
  ANDROID_BETA_INVITE_SNOOZE_MS,
  isAndroidBetaInvitePath,
  isAndroidBetaInviteSilenced,
  mayOfferAndroidBetaInvite,
  readAndroidBetaInviteAnswer,
  shouldOfferAndroidBetaInvite,
  silenceAndroidBetaInvite,
  snoozeAndroidBetaInvite,
} from './android-beta-invite';

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const DESKTOP_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const NOW = 1_800_000_000_000;

describe('isAndroidBetaInvitePath', () => {
  it.each(['/ja', '/en/practice', '/en/practice/fen', '/ja/dojo', '/es/games', '/pt-BR/learn/x'])(
    'allows %s',
    (pathname) => {
      expect(isAndroidBetaInvitePath(pathname)).toBe(true);
    }
  );

  it.each([
    '/ja/android-beta',
    '/ja/android-beta/',
    '/en/games/play',
    '/en/games/play/result',
    '/en/practice/fen/session',
    '/en/practice/coordinate-quiz/challenge',
    '/en/practice/knight-tour/result',
    '/en/sign-in',
    '/en/sign-up',
    '/en/reset-password',
  ])('keeps the modal off %s', (pathname) => {
    expect(isAndroidBetaInvitePath(pathname)).toBe(false);
  });
});

describe('isAndroidBetaInviteSilenced', () => {
  it('is not silenced with no stored answer', () => {
    expect(isAndroidBetaInviteSilenced(null, NOW)).toBe(false);
  });

  it('is silenced for good by "never"', () => {
    expect(isAndroidBetaInviteSilenced('never', NOW + 10 * ANDROID_BETA_INVITE_SNOOZE_MS)).toBe(
      true
    );
  });

  it('is silenced until the stored time and not after', () => {
    expect(isAndroidBetaInviteSilenced(String(NOW + 1), NOW)).toBe(true);
    expect(isAndroidBetaInviteSilenced(String(NOW), NOW)).toBe(false);
  });

  it('ignores a value it cannot read', () => {
    expect(isAndroidBetaInviteSilenced('garbage', NOW)).toBe(false);
  });
});

describe('shouldOfferAndroidBetaInvite', () => {
  const eligible = {
    userAgent: ANDROID_CHROME,
    pathname: '/ja/dojo',
    stored: null,
    now: NOW,
    consentAnswered: true,
    otherModalOpen: false,
  };

  it('offers to an Android browser with nothing in the way', () => {
    expect(shouldOfferAndroidBetaInvite(eligible)).toBe(true);
  });

  it.each([
    ['an iPhone', { userAgent: IPHONE_SAFARI }],
    ['a desktop', { userAgent: DESKTOP_CHROME }],
    ['a game in progress', { pathname: '/ja/games/play' }],
    ['an unanswered consent banner', { consentAnswered: false }],
    ['another open modal', { otherModalOpen: true }],
    ['"never"', { stored: 'never' }],
    ['a running snooze', { stored: String(NOW + 1000) }],
  ])('does not offer with %s', (_name, override) => {
    expect(shouldOfferAndroidBetaInvite({ ...eligible, ...override })).toBe(false);
  });
});

describe('mayOfferAndroidBetaInvite', () => {
  const visitor = { userAgent: ANDROID_CHROME, pathname: '/ja/dojo', stored: null, now: NOW };

  it('holds for an Android browser on an ordinary page with no answer stored', () => {
    expect(mayOfferAndroidBetaInvite(visitor)).toBe(true);
  });

  it.each([
    ['an iPhone', { userAgent: IPHONE_SAFARI }],
    ['a game in progress', { pathname: '/ja/games/play' }],
    ['"never"', { stored: 'never' }],
  ])('does not hold with %s', (_name, override) => {
    expect(mayOfferAndroidBetaInvite({ ...visitor, ...override })).toBe(false);
  });
});

describe('stored answer', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reads null before any answer', () => {
    expect(readAndroidBetaInviteAnswer()).toBeNull();
  });

  it('snoozes for the snooze length from now', () => {
    snoozeAndroidBetaInvite(NOW);
    const stored = window.localStorage.getItem(ANDROID_BETA_INVITE_KEY);
    expect(isAndroidBetaInviteSilenced(stored, NOW + ANDROID_BETA_INVITE_SNOOZE_MS - 1)).toBe(true);
    expect(isAndroidBetaInviteSilenced(stored, NOW + ANDROID_BETA_INVITE_SNOOZE_MS)).toBe(false);
  });

  it('silences for good', () => {
    silenceAndroidBetaInvite();
    expect(isAndroidBetaInviteSilenced(readAndroidBetaInviteAnswer() ?? null, NOW * 2)).toBe(true);
  });
});
