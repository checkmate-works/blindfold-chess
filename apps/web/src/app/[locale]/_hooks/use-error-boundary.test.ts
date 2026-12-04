// @vitest-environment jsdom
import { SUPPORTED_LOCALES } from '@/config';
import * as Sentry from '@sentry/nextjs';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useErrorBoundary } from './use-error-boundary';

vi.mock('@sentry/nextjs');

const COPY_KEYS = ['title', 'description', 'tryAgain', 'goHome'] as const;

function renderAt(pathname: string) {
  window.history.replaceState({}, '', pathname);
  return renderHook(() => useErrorBoundary(new Error('boom')));
}

describe('useErrorBoundary', () => {
  /**
   * The compiler already rejects a missing locale (`satisfies Record<Locale,
   * …>`), but not a locale whose entry was filled in with the English text to
   * make the compiler happy — which is the failure this boundary actually had.
   */
  describe('copy', () => {
    it.each([...SUPPORTED_LOCALES])('has all four strings for %s', (locale) => {
      const { result } = renderAt(`/${locale}/practice`);

      expect(result.current.locale).toBe(locale);
      for (const key of COPY_KEYS) {
        expect(result.current.t[key].length).toBeGreaterThan(0);
      }
    });

    it('translates rather than repeating English in every locale', () => {
      const titles = SUPPORTED_LOCALES.map(
        (locale) => renderAt(`/${locale}`).result.current.t.title
      );

      expect(new Set(titles).size).toBe(SUPPORTED_LOCALES.length);
    });
  });

  it('reports the error to Sentry', () => {
    const error = new Error('boom');
    window.history.replaceState({}, '', '/en');

    renderHook(() => useErrorBoundary(error));

    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });

  it('does not report a network-level fetch failure from the streamed page payload', () => {
    vi.mocked(Sentry.captureException).mockClear();
    window.history.replaceState({}, '', '/en/sign-in');

    renderHook(() => useErrorBoundary(new TypeError('Load failed')));

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('still reports a TypeError our own code raised', () => {
    vi.mocked(Sentry.captureException).mockClear();
    const error = new TypeError("Cannot read properties of undefined (reading 'x')");
    window.history.replaceState({}, '', '/en');

    renderHook(() => useErrorBoundary(error));

    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });
});
