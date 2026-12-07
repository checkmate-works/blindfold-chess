import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  APP_INSTALL_ATTRIBUTE,
  APP_INSTALL_BANNER_CLASS,
  APP_INSTALL_BANNER_CSS,
  APP_INSTALL_BOOTSTRAP_SCRIPT,
  APP_INSTALL_DISMISSED_KEY,
  APP_INSTALL_VARIANTS,
  type AppInstallVariant,
  dismissAppInstallBanner,
} from './app-install-banner-script';

/**
 * The no-flash contract, end to end: User-Agent and stored dismissal ->
 * bootstrap script -> `<html data-app-install>` -> CSS rule -> which banner
 * variant is displayed.
 *
 * The script is run rather than imported: it ships as text injected into
 * `<head>`, so its behaviour is a property of those bytes, not of a function.
 * The CSS is applied through a real `<style>` and read back with
 * `getComputedStyle`, because a rename on either side of the attribute leaves
 * both halves individually sensible and the banner never showing.
 */

const UA = {
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iPhoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iPhoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  iPhoneInAppWebView:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iPhoneLine:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0',
  iPhoneLineWithSafariToken:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1 Line/14.19.0',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
} as const;

function setDevice(userAgent: string, maxTouchPoints = 0): void {
  Object.defineProperty(window.navigator, 'userAgent', { value: userAgent, configurable: true });
  Object.defineProperty(window.navigator, 'maxTouchPoints', {
    value: maxTouchPoints,
    configurable: true,
  });
}

function bootstrap(): void {
  new Function(APP_INSTALL_BOOTSTRAP_SCRIPT)();
}

function renderBanners(): Record<AppInstallVariant, HTMLElement> {
  document.head.innerHTML = `<style>${APP_INSTALL_BANNER_CSS}</style>`;
  document.body.innerHTML = Object.values(APP_INSTALL_VARIANTS)
    .map((id) => `<div class="${APP_INSTALL_BANNER_CLASS}" data-variant="${id}">${id}</div>`)
    .join('');
  const pick = (id: AppInstallVariant) =>
    document.body.querySelector<HTMLElement>(`[data-variant='${id}']`) as HTMLElement;
  return { ios: pick('ios'), 'android-beta': pick('android-beta') };
}

function displayedVariants(): AppInstallVariant[] {
  const banners = renderBanners();
  bootstrap();
  return (Object.keys(banners) as AppInstallVariant[]).filter(
    (id) => getComputedStyle(banners[id]).display !== 'none'
  );
}

beforeEach(() => {
  document.documentElement.removeAttribute(APP_INSTALL_ATTRIBUTE);
  window.localStorage.clear();
  window.history.replaceState(null, '', '/en');
});

afterEach(() => {
  // The instance properties shadow jsdom's own getters; deleting them
  // restores the defaults for the next test file.
  Reflect.deleteProperty(window.navigator, 'userAgent');
  Reflect.deleteProperty(window.navigator, 'maxTouchPoints');
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('app install banner bootstrap: who sees which variant', () => {
  it.each([
    ['iPhone Safari (has its own Smart App Banner)', UA.iPhoneSafari, 0, null],
    ['iPhone Chrome (CriOS)', UA.iPhoneChrome, 5, 'ios'],
    ['iPhone Firefox (FxiOS)', UA.iPhoneFirefox, 5, 'ios'],
    ['an iPhone in-app WebView (neither Version/ nor Safari/)', UA.iPhoneInAppWebView, 5, 'ios'],
    ['iPhone LINE as it ships ("Safari Line/")', UA.iPhoneLine, 5, 'ios'],
    ['iPhone LINE carrying the full Safari tokens', UA.iPhoneLineWithSafariToken, 5, 'ios'],
    ['iPad Safari sending the desktop Mac UA', UA.macSafari, 5, null],
    ['Mac Safari (no touch points)', UA.macSafari, 0, null],
    ['Android Chrome', UA.androidChrome, 5, 'android-beta'],
    ['Windows Chrome', UA.windowsChrome, 0, null],
  ] as const)('%s -> %s', (_name, userAgent, touchPoints, expected) => {
    setDevice(userAgent, touchPoints);

    const shown = displayedVariants();

    expect(document.documentElement.getAttribute(APP_INSTALL_ATTRIBUTE)).toBe(expected);
    expect(shown).toEqual(expected ? [expected] : []);
  });

  it('displays only the variant the attribute names, never both', () => {
    setDevice(UA.androidChrome, 5);

    expect(displayedVariants()).toEqual(['android-beta']);
  });
});

describe('app install banner bootstrap: dismissal', () => {
  it('stays hidden after the visitor closed the same variant', () => {
    setDevice(UA.iPhoneChrome, 5);
    window.localStorage.setItem(APP_INSTALL_DISMISSED_KEY, 'ios');

    expect(displayedVariants()).toEqual([]);
    expect(document.documentElement.hasAttribute(APP_INSTALL_ATTRIBUTE)).toBe(false);
  });

  it('shows again when the stored ID belongs to a different variant', () => {
    // The release path: a renamed Android variant ID reaches people who
    // closed the testers banner.
    setDevice(UA.androidChrome, 5);
    window.localStorage.setItem(APP_INSTALL_DISMISSED_KEY, 'android-old');

    expect(displayedVariants()).toEqual(['android-beta']);
  });

  it('shows nothing when localStorage throws, since a dismissal could not be saved', () => {
    setDevice(UA.androidChrome, 5);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(displayedVariants()).toEqual([]);
    expect(document.documentElement.hasAttribute(APP_INSTALL_ATTRIBUTE)).toBe(false);
  });

  it('dismissAppInstallBanner stores the variant and hides it at once', () => {
    setDevice(UA.iPhoneChrome, 5);
    const banners = renderBanners();
    bootstrap();
    expect(getComputedStyle(banners.ios).display).not.toBe('none');

    dismissAppInstallBanner('ios');

    expect(window.localStorage.getItem(APP_INSTALL_DISMISSED_KEY)).toBe('ios');
    expect(getComputedStyle(banners.ios).display).toBe('none');
  });
});

describe('app install banner bootstrap: the Android testers page', () => {
  it.each(['/ja/android-beta', '/en/android-beta/'])(
    'does not link the testers page to itself on %s',
    (path) => {
      setDevice(UA.androidChrome, 5);
      window.history.replaceState(null, '', path);

      expect(displayedVariants()).toEqual([]);
    }
  );

  it('still shows on other pages whose path merely contains the segment', () => {
    setDevice(UA.androidChrome, 5);
    window.history.replaceState(null, '', '/ja/android-beta-news');

    expect(displayedVariants()).toEqual(['android-beta']);
  });
});
