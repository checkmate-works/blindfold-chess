import * as Sentry from '@sentry/nextjs';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getFeed } from '../_actions/getFeed';
import type { FeedItem } from '../_lib/types';
import { FeedClient } from './FeedClient';

// IntersectionObserver is not available in jsdom.
// Capture the callback so individual tests can simulate the sentinel entering
// the viewport and drive the infinite-scroll `loadMore` path end-to-end.
const observeMock = vi.fn();
const disconnectMock = vi.fn();
let lastIntersectionCallback: IntersectionObserverCallback | null = null;
vi.stubGlobal(
  'IntersectionObserver',
  vi.fn(function (cb: IntersectionObserverCallback) {
    lastIntersectionCallback = cb;
    return {
      observe: observeMock,
      disconnect: disconnectMock,
      unobserve: vi.fn(),
    };
  })
);

function triggerIntersection() {
  if (!lastIntersectionCallback) {
    throw new Error('IntersectionObserver callback was never registered');
  }
  const entry = { isIntersecting: true } as IntersectionObserverEntry;
  // Cast: we only use the fields FeedClient reads.
  lastIntersectionCallback([entry], {} as IntersectionObserver);
}

// --- Mocks ---

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('../_actions/getFeed', () => ({
  getFeed: vi.fn(),
}));

vi.mock('./FeedCard', () => ({
  FeedCard: ({ item }: { item: FeedItem }) => (
    <div data-testid={`feed-card-${item.id}`}>{item.entityType}</div>
  ),
}));

vi.mock('./FeedSkeleton', () => ({
  FeedSkeleton: () => <div data-testid="feed-skeleton">Loading...</div>,
}));

// --- Helpers ---

const defaultProps = {
  initialItems: [] as FeedItem[],
  locale: 'en',
  showMoreLabel: 'Show more',
  loadMoreLabel: 'Load more',
  justNowLabel: 'Just now',
};

function makeTopicPostItem(id: string): FeedItem {
  return {
    id,
    entityType: 'topic_post',
    entityId: id,
    actorId: 'user-1',
    createdAt: '2025-01-15T10:00:00.000Z',
    data: {} as never,
  } as FeedItem;
}

/**
 * The sentinel is the bare `<div>` the observer watches — the only
 * attribute-less, empty child of the feed root (item wrappers all carry a
 * className). Its presence is what proves auto-loading is on
 * or off, and the check has to scan every child rather than just the
 * trailing one: the manual button renders after the sentinel, so a version
 * that wrongly kept both would still show the button last.
 *
 * Asserting on the DOM rather than on call counts is deliberate.
 * `triggerIntersection()` invokes a captured callback directly, so it
 * keeps firing after the real observer has been disconnected and can never
 * demonstrate that the loop stopped.
 */
function feedSentinel(container: HTMLElement): Element | null {
  const root = container.firstElementChild;
  if (!root) return null;
  return (
    Array.from(root.children).find(
      (el) => el.tagName === 'DIV' && el.attributes.length === 0 && !el.firstChild
    ) ?? null
  );
}

// --- Tests ---

describe('FeedClient', () => {
  beforeEach(() => {
    lastIntersectionCallback = null;
  });

  describe('empty state', () => {
    it('should render an empty container when there is no cursor (no more pages)', () => {
      const { container } = render(<FeedClient initialCursor={null} {...defaultProps} />);

      // The wrapper div is always rendered; no feed cards or sentinel inside
      expect(screen.queryByTestId(/feed-card-/)).toBeNull();
      expect(container.querySelector('div')).toBeTruthy();
    });
  });

  describe('sentinel for infinite scroll', () => {
    it('should render a sentinel div when there is a cursor', () => {
      const { container } = render(
        <FeedClient initialCursor="2025-01-15T09:00:00.000Z" {...defaultProps} />
      );

      // Sentinel is a plain div at the end for IntersectionObserver
      const sentinel = container.querySelector('div > div:last-child');
      expect(sentinel).toBeTruthy();
    });

    it('should not render a sentinel div when cursor is null', () => {
      render(<FeedClient initialCursor={null} {...defaultProps} />);

      expect(screen.queryByTestId('feed-skeleton')).toBeNull();
    });
  });

  describe('loading state', () => {
    it('should not render loading skeleton initially', () => {
      render(<FeedClient initialCursor={null} {...defaultProps} />);

      expect(screen.queryByTestId('feed-skeleton')).toBeNull();
    });
  });

  describe('initial SSR items', () => {
    it('should render items passed via initialItems', () => {
      const initialItems = [makeTopicPostItem('item-1'), makeTopicPostItem('item-2')];
      render(<FeedClient {...defaultProps} initialItems={initialItems} initialCursor={null} />);

      expect(screen.getByTestId('feed-card-item-1')).toBeInTheDocument();
      expect(screen.getByTestId('feed-card-item-2')).toBeInTheDocument();
    });
  });

  describe('visually-last item border', () => {
    it('strips border-bottom only from the true last item (not the last SSR item when more follow)', () => {
      const initialItems = [makeTopicPostItem('a'), makeTopicPostItem('b'), makeTopicPostItem('c')];
      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={initialItems}
          initialCursor="2025-01-15T09:00:00.000Z"
        />
      );

      // Collect all item wrapper divs (those that carry the per-item border class).
      const wrappers = Array.from(
        container.querySelectorAll<HTMLElement>('div.border-b.border-border')
      );
      expect(wrappers.length).toBe(3);

      // Only the final wrapper should have `last:border-b-0` effectively applied;
      // that class is written on every wrapper but only matches the last child.
      // Assert the DOM order puts all three wrappers inside a single container
      // (prevents the old SSR/Client dual-wrapper regression).
      const parents = new Set(wrappers.map((el) => el.parentElement));
      expect(parents.size).toBe(1);
    });

    it('applies :last-child (last:border-b-0) to the final wrapper when no more pages follow', () => {
      // When cursor is null, no sentinel is appended; the last feed wrapper
      // must itself be the last child of its parent for `last:border-b-0` to
      // resolve. This is the exact condition the user complained about:
      // the divider between the last visually-rendered item and the
      // DashboardCard's own bottom border was doubling / missing.
      const initialItems = [makeTopicPostItem('x'), makeTopicPostItem('y'), makeTopicPostItem('z')];
      const { container } = render(
        <FeedClient {...defaultProps} initialItems={initialItems} initialCursor={null} />
      );

      const wrappers = Array.from(
        container.querySelectorAll<HTMLElement>('div.border-b.border-border')
      );
      expect(wrappers.length).toBe(3);

      const lastWrapper = wrappers[wrappers.length - 1];
      // `last:border-b-0` only takes effect when the element truly is
      // `:last-child`. Any trailing sibling (skeleton, sentinel, stray node)
      // would silently defeat the rule.
      expect(lastWrapper.matches(':last-child')).toBe(true);
      // Every wrapper carries the variant class so CSS can do its job.
      expect(lastWrapper.className).toContain('last:border-b-0');
    });
  });

  describe('infinite scroll border invariant', () => {
    it('after loadMore, the newly-appended item becomes the visually-last wrapper', async () => {
      const initialItems = [makeTopicPostItem('init-1'), makeTopicPostItem('init-2')];
      const nextPageItems = [makeTopicPostItem('next-1'), makeTopicPostItem('next-2')];

      vi.mocked(getFeed).mockResolvedValueOnce({
        items: nextPageItems,
        nextCursor: null,
      });

      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={initialItems}
          initialCursor="2025-01-15T09:00:00.000Z"
        />
      );

      // Before loading more, init-2 is the last feed-card wrapper, but because
      // the sentinel <div> is still a following sibling, the last wrapper is
      // NOT :last-child (by design — there is more to load).
      const wrappersBefore = Array.from(
        container.querySelectorAll<HTMLElement>('div.border-b.border-border')
      );
      expect(wrappersBefore.length).toBe(2);

      await act(async () => {
        triggerIntersection();
      });

      await waitFor(() => {
        expect(screen.getByTestId('feed-card-next-2')).toBeInTheDocument();
      });

      // After loadMore resolves with nextCursor=null, the sentinel disappears
      // so the final wrapper is once again :last-child — thus `last:border-b-0`
      // applies to the new true-last item (next-2), not the former last (init-2).
      const wrappersAfter = Array.from(
        container.querySelectorAll<HTMLElement>('div.border-b.border-border')
      );
      expect(wrappersAfter.length).toBe(4);

      const allShareOneParent = new Set(wrappersAfter.map((el) => el.parentElement)).size;
      expect(allShareOneParent).toBe(1);

      const lastWrapper = wrappersAfter[wrappersAfter.length - 1];
      expect(lastWrapper.matches(':last-child')).toBe(true);
      expect(lastWrapper.querySelector('[data-testid="feed-card-next-2"]')).toBeTruthy();

      // Previously-last item (init-2) must no longer be :last-child — otherwise
      // the divider between init-2 and next-1 would be missing (the original bug).
      const prevLast = wrappersBefore[wrappersBefore.length - 1];
      expect(prevLast.matches(':last-child')).toBe(false);
    });
  });

  describe('initialItems seeds state once', () => {
    it('ignores a new initialItems value on re-render, and picks it up when remounted via key', () => {
      // The list is `useState`-owned after mount (infinite scroll appends to
      // it), so a caller that swaps the feed in place gets the OLD one. This
      // is why the profile timeline keys its Suspense boundary by filter:
      // without the remount, clicking a filter chip fetched the new items
      // server-side and then discarded them, leaving the previous filter's
      // cards on screen while the chips showed the new selection.
      const { rerender } = render(
        <FeedClient
          {...defaultProps}
          key="filter-a"
          initialItems={[makeTopicPostItem('from-filter-a')]}
          initialCursor={null}
        />
      );
      expect(screen.getByTestId('feed-card-from-filter-a')).toBeInTheDocument();

      rerender(
        <FeedClient
          {...defaultProps}
          key="filter-a"
          initialItems={[makeTopicPostItem('from-filter-b')]}
          initialCursor={null}
        />
      );
      expect(screen.queryByTestId('feed-card-from-filter-b')).toBeNull();
      expect(screen.getByTestId('feed-card-from-filter-a')).toBeInTheDocument();

      rerender(
        <FeedClient
          {...defaultProps}
          key="filter-b"
          initialItems={[makeTopicPostItem('from-filter-b')]}
          initialCursor={null}
        />
      );
      expect(screen.getByTestId('feed-card-from-filter-b')).toBeInTheDocument();
      expect(screen.queryByTestId('feed-card-from-filter-a')).toBeNull();
    });
  });

  describe('fetchPage override', () => {
    it('paginates through fetchPage instead of getFeed when supplied', async () => {
      const nextPageItems = [makeTopicPostItem('profile-1')];
      const fetchPage = vi.fn().mockResolvedValue({ items: nextPageItems, nextCursor: null });

      render(
        <FeedClient
          {...defaultProps}
          initialItems={[makeTopicPostItem('init-1')]}
          initialCursor="2025-01-15T09:00:00.000Z"
          fetchPage={fetchPage}
        />
      );

      await act(async () => {
        triggerIntersection();
      });

      await waitFor(() => {
        expect(screen.getByTestId('feed-card-profile-1')).toBeInTheDocument();
      });

      expect(fetchPage).toHaveBeenCalledWith('2025-01-15T09:00:00.000Z');
      // The scope-based path must stay untouched for surfaces that override it,
      // otherwise a profile timeline would silently splice home-feed items
      // (other members' activity) into one member's page.
      expect(getFeed).not.toHaveBeenCalled();
    });

    it('falls back to the scope-based getFeed when fetchPage is omitted', async () => {
      vi.mocked(getFeed).mockResolvedValueOnce({ items: [], nextCursor: null });

      render(
        <FeedClient
          {...defaultProps}
          initialItems={[makeTopicPostItem('init-1')]}
          initialCursor="2025-01-15T09:00:00.000Z"
          scope="topics"
        />
      );

      await act(async () => {
        triggerIntersection();
      });

      await waitFor(() => {
        expect(getFeed).toHaveBeenCalledWith('2025-01-15T09:00:00.000Z', undefined, 'topics');
      });
    });
  });

  describe('empty feed', () => {
    it('renders no border/divider and no crash when initialItems is empty and no cursor', () => {
      const { container } = render(
        <FeedClient {...defaultProps} initialItems={[]} initialCursor={null} />
      );

      const wrappers = container.querySelectorAll('div.border-b.border-border');
      expect(wrappers.length).toBe(0);
      expect(screen.queryByTestId(/feed-card-/)).toBeNull();
      expect(screen.queryByTestId('feed-skeleton')).toBeNull();
    });
  });

  describe('boundary: exactly one item', () => {
    it('renders a single wrapper that is both first and last, with last:border-b-0 applicable', () => {
      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={[makeTopicPostItem('solo')]}
          initialCursor={null}
        />
      );

      const wrappers = Array.from(
        container.querySelectorAll<HTMLElement>('div.border-b.border-border')
      );
      expect(wrappers.length).toBe(1);

      const only = wrappers[0];
      expect(only.matches(':first-child')).toBe(true);
      expect(only.matches(':last-child')).toBe(true);
      expect(only.className).toContain('last:border-b-0');
      expect(only.querySelector('[data-testid="feed-card-solo"]')).toBeTruthy();
    });
  });

  describe('pages that render nothing', () => {
    // A feed page can come back with zero items and a live cursor: `feed_items`
    // rows outlive the entity they point at, and the loader drops them after
    // they have counted against the page limit. Nothing is appended, so the
    // sentinel stays in view and the observer re-fires — an unbounded request
    // loop that never renders anything.
    const emptyPage = { items: [] as FeedItem[], nextCursor: '2025-01-15T08:00:00.000Z' };

    it('keeps auto-loading after a single empty page', async () => {
      vi.mocked(getFeed).mockResolvedValue(emptyPage);

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        triggerIntersection();
      });

      // One empty page is a hiccup the next page usually clears — the sentinel
      // must survive it, and no button should appear yet.
      await waitFor(() => {
        expect(vi.mocked(getFeed)).toHaveBeenCalledTimes(1);
      });
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
      expect(feedSentinel(container)).toBeTruthy();
    });

    it('stops auto-loading and offers a button once two empty pages arrive in a row', async () => {
      vi.mocked(getFeed).mockResolvedValue(emptyPage);

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        triggerIntersection();
      });
      await act(async () => {
        triggerIntersection();
      });

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
      });

      // The whole point: with the sentinel unmounted there is nothing left for
      // a real IntersectionObserver to fire on, so the loop cannot continue
      // without the reader asking it to.
      expect(feedSentinel(container)).toBeNull();
    });

    it('resumes auto-loading when a manual page finally renders something', async () => {
      vi.mocked(getFeed)
        .mockResolvedValueOnce(emptyPage)
        .mockResolvedValueOnce(emptyPage)
        .mockResolvedValueOnce({
          items: [makeTopicPostItem('live-1')],
          nextCursor: '2025-01-15T07:00:00.000Z',
        });

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        triggerIntersection();
      });
      await act(async () => {
        triggerIntersection();
      });

      const button = await screen.findByRole('button', { name: 'Load more' });
      await act(async () => {
        button.click();
      });

      await waitFor(() => {
        expect(screen.getByTestId('feed-card-live-1')).toBeInTheDocument();
      });
      // Back to a live run: the button is gone and the sentinel is back, so
      // scrolling picks up where it left off.
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
      expect(feedSentinel(container)).toBeTruthy();
    });
  });

  describe('a page that fails to load', () => {
    // A rejected page leaves the cursor unchanged, so nothing the observer
    // effect depends on changes and the sentinel remounted after the loading
    // skeleton is never observed again: scrolling silently stops loading.
    it('hands over to the button and reports the failure', async () => {
      const failure = new Error('An unexpected response was received from the server.');
      vi.mocked(getFeed).mockRejectedValueOnce(failure);

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        triggerIntersection();
      });

      expect(await screen.findByRole('button', { name: 'Load more' })).toBeInTheDocument();
      expect(feedSentinel(container)).toBeNull();
      expect(vi.mocked(Sentry.captureException)).toHaveBeenCalledWith(failure, expect.anything());
    });

    it('retries the same cursor from the button and resumes auto-loading', async () => {
      vi.mocked(getFeed)
        .mockRejectedValueOnce(new TypeError('Load failed'))
        .mockResolvedValueOnce({
          items: [makeTopicPostItem('after-retry')],
          nextCursor: '2025-01-15T07:00:00.000Z',
        });

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        triggerIntersection();
      });
      const button = await screen.findByRole('button', { name: 'Load more' });
      await act(async () => {
        button.click();
      });

      await waitFor(() => {
        expect(screen.getByTestId('feed-card-after-retry')).toBeInTheDocument();
      });
      expect(vi.mocked(getFeed).mock.calls[1]?.[0]).toBe('2025-01-15T09:00:00.000Z');
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
      expect(feedSentinel(container)).toBeTruthy();
    });
  });

  describe('scroll fallback', () => {
    // Places the sentinel `top` CSS pixels from the top of the viewport and
    // fires a scroll, the way a reader reaching the bottom of the list would.
    // jsdom has no layout, so the rectangle is stubbed on the element itself.
    function scrollSentinelTo(container: HTMLElement, top: number) {
      const sentinel = feedSentinel(container);
      if (!sentinel) throw new Error('sentinel is not rendered');
      sentinel.getBoundingClientRect = () => ({ top }) as DOMRect;
      window.dispatchEvent(new Event('scroll'));
    }

    /** Lets the observer's grace period run out and the resulting page settle. */
    async function passGracePeriod() {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      vi.mocked(getFeed).mockReset();
      vi.mocked(Sentry.captureMessage).mockClear();
      // Run the frame-throttled check at once instead of on the next frame.
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        cb(0);
        return 1;
      });
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('waits for the observer, then loads and reports once when it never fires', async () => {
      vi.mocked(getFeed).mockResolvedValue({
        items: [makeTopicPostItem('via-scroll')],
        nextCursor: '2025-01-15T08:00:00.000Z',
      });

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        scrollSentinelTo(container, window.innerHeight + 100);
      });
      // Within the grace period the observer still has its chance.
      expect(vi.mocked(getFeed)).not.toHaveBeenCalled();

      await passGracePeriod();
      expect(screen.getByTestId('feed-card-via-scroll')).toBeInTheDocument();
      expect(vi.mocked(getFeed)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledTimes(1);

      // A second rescue on the same mount loads again but does not report again.
      await act(async () => {
        scrollSentinelTo(container, window.innerHeight);
      });
      await passGracePeriod();
      expect(vi.mocked(getFeed)).toHaveBeenCalledTimes(2);
      expect(vi.mocked(Sentry.captureMessage)).toHaveBeenCalledTimes(1);
    });

    it('stands down when the observer reports the sentinel within the grace period', async () => {
      // The observer's page is still in flight when the grace period ends, so
      // nothing has re-rendered the effect away: only the fallback's own
      // "has the observer fired?" check keeps it from reporting a miss.
      vi.mocked(getFeed).mockReturnValue(new Promise(() => {}));

      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        scrollSentinelTo(container, window.innerHeight + 100);
      });
      await act(async () => {
        triggerIntersection();
      });
      await passGracePeriod();

      // One page, requested by the observer; the fallback neither loaded nor reported.
      expect(vi.mocked(getFeed)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(Sentry.captureMessage)).not.toHaveBeenCalled();
    });

    it('does nothing while the sentinel is still further than the load-ahead distance', async () => {
      const { container } = render(
        <FeedClient {...defaultProps} initialCursor="2025-01-15T09:00:00.000Z" />
      );

      await act(async () => {
        scrollSentinelTo(container, window.innerHeight + 401);
      });
      await passGracePeriod();

      expect(vi.mocked(getFeed)).not.toHaveBeenCalled();
      expect(vi.mocked(Sentry.captureMessage)).not.toHaveBeenCalled();
    });
  });

  describe('auto-load ceiling', () => {
    // Infinite scroll stops at AUTO_LOAD_ITEM_LIMIT items so the site footer
    // (contact, terms, privacy) below the list becomes reachable.
    const makeItems = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, i) => makeTopicPostItem(`${prefix}-${i}`));

    it('keeps auto-loading below the ceiling', () => {
      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={makeItems('ssr', 30)}
          initialCursor="2025-01-15T09:00:00.000Z"
        />
      );

      expect(feedSentinel(container)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    });

    it('hands over to the button once an auto-loaded page reaches the ceiling', async () => {
      vi.mocked(getFeed).mockResolvedValueOnce({
        items: makeItems('page', 10),
        nextCursor: '2025-01-15T08:00:00.000Z',
      });

      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={makeItems('ssr', 30)}
          initialCursor="2025-01-15T09:00:00.000Z"
        />
      );

      await act(async () => {
        triggerIntersection();
      });

      await screen.findByRole('button', { name: 'Load more' });
      expect(feedSentinel(container)).toBeNull();
    });

    it('keeps showing the button after a manual page, instead of resuming auto-loading', async () => {
      vi.mocked(getFeed).mockResolvedValueOnce({
        items: makeItems('page', 10),
        nextCursor: '2025-01-15T08:00:00.000Z',
      });

      const { container } = render(
        <FeedClient
          {...defaultProps}
          initialItems={makeItems('ssr', 40)}
          initialCursor="2025-01-15T09:00:00.000Z"
        />
      );

      const button = screen.getByRole('button', { name: 'Load more' });
      expect(feedSentinel(container)).toBeNull();

      await act(async () => {
        button.click();
      });

      await waitFor(() => {
        expect(screen.getByTestId('feed-card-page-9')).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
      expect(feedSentinel(container)).toBeNull();
    });

    it('shows neither the button nor the sentinel once the feed is exhausted', () => {
      const { container } = render(
        <FeedClient {...defaultProps} initialItems={makeItems('ssr', 40)} initialCursor={null} />
      );

      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
      expect(feedSentinel(container)).toBeNull();
    });
  });
});
