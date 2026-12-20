import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type IntersectionCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observerCallbacks: IntersectionCallback[] = [];

class MockIntersectionObserver {
  constructor(callback: IntersectionCallback) {
    observerCallbacks.push(callback);
  }
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}

const mockAuth = vi.fn();
vi.mock('@/app/[locale]/_contexts/AuthContext', () => ({ useAuth: () => mockAuth() }));

const mockMark = vi.fn();
vi.mock('../_actions/markGuidePageRead', () => ({
  markGuidePageRead: (...args: unknown[]) => mockMark(...args),
}));

/** Scrolls every mounted marker into view. */
async function reachEnd() {
  await act(async () => {
    for (const callback of observerCallbacks) callback([{ isIntersecting: true }]);
  });
}

/**
 * A fresh copy of the component per test: the pages a tab has reported are
 * kept at module level, and must not carry over from one test to the next.
 */
async function loadMarker() {
  vi.resetModules();
  return (await import('./GuidePageReadMarker')).GuidePageReadMarker;
}

beforeEach(() => {
  observerCallbacks = [];
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  mockAuth.mockReturnValue({ user: { id: 'user-1' }, isLoading: false });
  mockMark.mockReset();
  mockMark.mockResolvedValue({ status: 'recorded' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GuidePageReadMarker', () => {
  it('reports the page once the reader reaches the end of its text', async () => {
    const Marker = await loadMarker();
    render(<Marker rank="5kyu" page={2} />);
    expect(mockMark).not.toHaveBeenCalled();

    await reachEnd();

    expect(mockMark).toHaveBeenCalledExactlyOnceWith('5kyu', 2);
  });

  it('reports nothing for a signed-out visitor', async () => {
    mockAuth.mockReturnValue({ user: null, isLoading: false });
    const Marker = await loadMarker();
    render(<Marker rank="5kyu" page={2} />);

    await reachEnd();

    expect(mockMark).not.toHaveBeenCalled();
  });

  it('waits for the session before reporting a page reached while it loads', async () => {
    mockAuth.mockReturnValue({ user: null, isLoading: true });
    const Marker = await loadMarker();
    const { rerender } = render(<Marker rank="5kyu" page={2} />);
    await reachEnd();
    expect(mockMark).not.toHaveBeenCalled();

    mockAuth.mockReturnValue({ user: { id: 'user-1' }, isLoading: false });
    rerender(<Marker rank="5kyu" page={2} />);
    await act(async () => {});

    expect(mockMark).toHaveBeenCalledExactlyOnceWith('5kyu', 2);
  });

  it('does not report a page again that this tab already reported', async () => {
    const Marker = await loadMarker();
    render(<Marker key="a" rank="5kyu" page={2} />);
    await reachEnd();
    cleanup();

    render(<Marker key="b" rank="5kyu" page={2} />);
    await reachEnd();

    expect(mockMark).toHaveBeenCalledOnce();
  });

  it('tries again on a later view after a failed report', async () => {
    mockMark.mockRejectedValueOnce(new Error('network'));
    const Marker = await loadMarker();
    render(<Marker key="a" rank="5kyu" page={2} />);
    await reachEnd();
    cleanup();

    render(<Marker key="b" rank="5kyu" page={2} />);
    await reachEnd();

    expect(mockMark).toHaveBeenCalledTimes(2);
  });
});
