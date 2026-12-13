// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useReplayUrlSync } from './use-replay-url-sync';

type Props = Parameters<typeof useReplayUrlSync>[0];

const INITIAL: Props = {
  currentPosition: -2,
  notationMovesLength: 40,
  effectiveFlipped: false,
  overviewView: 'summary',
};

/**
 * Stand-in for the App Router's `replaceState` patch, reduced to the one
 * behaviour these tests are about: a state carrying `__NA` is taken for the
 * router's own call and forwarded without recording the URL; any other state
 * gets the router's keys copied in and its URL recorded — which is what
 * `useSearchParams()` then reports.
 */
function installRouterPatch() {
  const native = window.history.replaceState.bind(window.history);
  const router = { url: window.location.pathname + window.location.search };
  window.history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    if (typeof data === 'object' && data !== null && '__NA' in data) {
      native(data, unused, url);
      return;
    }
    if (url) {
      const next = new URL(url, window.location.href);
      router.url = next.pathname + next.search;
    }
    native({ ...(data as object | null), __NA: true }, unused, url);
  };
  return {
    router,
    restore: () => {
      window.history.replaceState = native;
    },
  };
}

describe('useReplayUrlSync', () => {
  let patch: ReturnType<typeof installRouterPatch>;

  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/en/games/shared/g1');
    patch = installRouterPatch();
    // The entry of a page the router has rendered carries the router's keys.
    window.history.replaceState(null, '', '/en/games/shared/g1');
    expect(window.history.state).toEqual({ __NA: true });
  });

  afterEach(() => {
    patch.restore();
    vi.useRealTimers();
  });

  /** Render, let the hook settle, then apply `change`. */
  function renderSettledThen(change: Partial<Props>) {
    const { rerender } = renderHook((props: Props) => useReplayUrlSync(props), {
      initialProps: INITIAL,
    });
    vi.advanceTimersByTime(1);
    rerender({ ...INITIAL, ...change });
  }

  const addressBar = () => window.location.pathname + window.location.search;

  it('lets the router see the tab it writes to the URL', () => {
    renderSettledThen({ overviewView: 'discussion' });

    expect(addressBar()).toBe('/en/games/shared/g1?tab=discussion');
    expect(patch.router.url).toBe(addressBar());
  });

  it('lets the router see the orientation it writes to the URL', () => {
    renderSettledThen({ effectiveFlipped: true });

    expect(addressBar()).toBe('/en/games/shared/g1?color=black');
    expect(patch.router.url).toBe(addressBar());
  });

  it('lets the router see the URL when stepping onto a move drops ?comment=', () => {
    window.history.replaceState(null, '', '/en/games/shared/g1?comment=c1');

    renderSettledThen({ currentPosition: 13 });

    expect(addressBar()).toBe('/en/games/shared/g1');
    expect(window.location.hash).toBe('#14');
    expect(patch.router.url).toBe(addressBar());
  });

  it('keeps the router keys on the history entry it rewrites', () => {
    renderSettledThen({ overviewView: 'aiReview' });

    expect(window.history.state).toEqual({ __NA: true });
  });

  it('writes nothing before the initial render has settled', () => {
    renderHook((props: Props) => useReplayUrlSync(props), { initialProps: INITIAL });

    expect(addressBar()).toBe('/en/games/shared/g1');
    expect(window.location.hash).toBe('');
  });
});
