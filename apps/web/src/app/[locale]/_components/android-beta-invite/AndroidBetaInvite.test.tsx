import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AndroidBetaInvite } from './AndroidBetaInvite';
import type { AndroidBetaInviteCopy } from './AndroidBetaInviteModal';
import { preloadAndroidBetaInvite } from './preload-android-beta-invite';

vi.mock('next/navigation', () => ({ usePathname: () => '/ja/dojo' }));
vi.mock('next/dynamic', () => ({
  default: () =>
    function StubModal() {
      return <div role="dialog" aria-label="invite" />;
    },
}));
vi.mock('./preload-android-beta-invite', () => ({ preloadAndroidBetaInvite: vi.fn() }));

const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const FIRST_IMAGE = { src: '/voice.webp', alt: 'Voice', width: 540, height: 1032 };
const COPY: AndroidBetaInviteCopy = {
  heading: 'Early access',
  slides: [{ title: 'Voice', body: 'Body.', image: FIRST_IMAGE, position: '1 / 1' }],
  carouselLabel: 'About the app',
  previous: 'Previous',
  next: 'Next',
  cta: 'See how to join',
  later: 'Not now',
  dontShowAgain: "Don't show this again",
};

const preload = vi.mocked(preloadAndroidBetaInvite);

function useUserAgent(userAgent: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('AndroidBetaInvite', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    document.documentElement.setAttribute('data-consent', 'denied');
    preload.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('data-consent');
  });

  it('starts fetching the first screenshot as soon as the page settles', () => {
    useUserAgent(ANDROID_CHROME);
    preload.mockReturnValue(new Promise(() => {}));
    render(<AndroidBetaInvite copy={COPY} href="/ja/android-beta" />);
    expect(preload).toHaveBeenCalledWith(FIRST_IMAGE);
  });

  it('fetches nothing for a visitor who cannot be asked', () => {
    useUserAgent(IPHONE_SAFARI);
    render(<AndroidBetaInvite copy={COPY} href="/ja/android-beta" />);
    expect(preload).not.toHaveBeenCalled();
  });

  it('opens after the delay once the screenshot is ready', async () => {
    useUserAgent(ANDROID_CHROME);
    let ready!: () => void;
    preload.mockReturnValue(new Promise<void>((resolve) => (ready = resolve)));
    render(<AndroidBetaInvite copy={COPY} href="/ja/android-beta" />);

    await advance(2500);
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => ready());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('opens anyway when the screenshot is slow to arrive', async () => {
    useUserAgent(ANDROID_CHROME);
    preload.mockReturnValue(new Promise(() => {}));
    render(<AndroidBetaInvite copy={COPY} href="/ja/android-beta" />);

    await advance(2500 + 1999);
    expect(screen.queryByRole('dialog')).toBeNull();
    await advance(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('stays closed when another modal opened while it waited', async () => {
    useUserAgent(ANDROID_CHROME);
    let ready!: () => void;
    preload.mockReturnValue(new Promise<void>((resolve) => (ready = resolve)));
    render(<AndroidBetaInvite copy={COPY} href="/ja/android-beta" />);

    await advance(2500);
    const other = document.createElement('div');
    other.setAttribute('data-app-modal', '');
    document.body.append(other);
    await act(async () => ready());

    expect(screen.queryByRole('dialog')).toBeNull();
    other.remove();
  });
});
