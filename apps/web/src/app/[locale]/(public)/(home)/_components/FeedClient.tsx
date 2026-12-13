'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import * as Sentry from '@sentry/nextjs';

import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { getFeed } from '../_actions/getFeed';
import type { FeedScope } from '../_actions/getFeed';
import type { FeedItem, FeedResponse } from '../_lib/types';
import { FeedCard } from './FeedCard';
import { FeedSkeleton } from './FeedSkeleton';

type Props = {
  /**
   * Initial feed items rendered server-side for SEO. Because this component
   * is a Client Component, Next.js still emits the initial HTML on the server,
   * so Googlebot receives real content while the browser hydrates into a
   * single scrolling list. Keeping SSR and infinite-scroll items in one
   * container lets `last:border-b-0` correctly target the visually-last item.
   *
   * SEEDS STATE ONCE — a later value for this prop is ignored, because the
   * list it feeds is owned by `useState` from then on (infinite scroll appends
   * to it). A surface that re-renders this component with a DIFFERENT feed
   * (one that swaps its feed in place, e.g. tabs over the same list) must
   * therefore force a remount with a `key`; otherwise the new items are
   * fetched server-side and then silently discarded, leaving the previous feed
   * on screen. Home and topics never change theirs in place, so they need no
   * key.
   */
  initialItems: FeedItem[];
  initialCursor: string | null;
  locale: string;
  showMoreLabel: string;
  /**
   * Label for the manual "load the next page" button, shown once auto-loading
   * has stopped — after too many empty pages ({@link EMPTY_PAGE_LIMIT}), after
   * a page fails to load, or once the list is full enough
   * ({@link AUTO_LOAD_ITEM_LIMIT}). Distinct
   * from `showMoreLabel`, which expands a truncated post body inside a card.
   */
  loadMoreLabel: string;
  justNowLabel: string;
  /**
   * Item layout. `'feed'` (default) renders a continuous divider list
   * (`border-b` between items) — the home feed. `'card'` renders each item as
   * a stand-alone bordered card spaced with `space-y-3` — matching the
   * catalog list pages (e.g. position-memory). Forwarded to `FeedCard`/
   * `ActivityCard` as well so the cards pick up their own border in `'card'`.
   */
  variant?: 'feed' | 'card';
  /** Size variant for the footer engagement actions (like + comment counter), forwarded to every `FeedCard`. */
  actionSize?: EngagementCounterSize;
  'data-tour-id'?: string;
};

/**
 * Where the next page comes from — exactly one of the two, never both.
 *
 * `scope` names a feed whose entity-type whitelist is resolved inside
 * `getFeed`, server-side; that is what stops a client from paginating an
 * arbitrary entity-type list, so home and topics keep using it. `fetchPage`
 * is for surfaces `scope` cannot express (the profile timeline, which pages
 * within one member) and takes a Server Action already bound
 * to that scope, so the client still only supplies the cursor. Either way the
 * pages must be consistent with `initialItems` — they land in the same list.
 *
 * A union rather than an optional override: with both readable at once, one
 * silently won, and `scope="topics" fetchPage={...}` type-checked while
 * quietly paginating something else entirely.
 */
type PaginationSource =
  | {
      /** Must match the scope used to build `initialItems`. Defaults to `'home'`. */
      scope?: FeedScope;
      fetchPage?: never;
    }
  | {
      scope?: never;
      fetchPage: (cursor: string) => Promise<FeedResponse>;
    };

/**
 * How many consecutive pages may come back with nothing to render before
 * auto-loading stops and hands the reader a button.
 *
 * A page can be empty while still carrying a cursor: `feed_items` rows outlive
 * the entity they point at, and the loader drops those rows after they have
 * already counted against the page limit. Since nothing is appended, the list
 * does not grow, the sentinel stays inside the observer's root margin, and the
 * next render re-fires it — an unbounded request loop that makes no progress.
 * Measured before this guard: 24 requests in 20s, zero items rendered, still
 * going.
 *
 * Two rather than one, because a single empty page is a normal hiccup that the
 * next page usually clears, and pausing on it would put a button in front of
 * readers who would never have noticed.
 */
const EMPTY_PAGE_LIMIT = 2;

/**
 * How many items the list may hold before infinite scroll hands over to the
 * manual button for good.
 *
 * @design Why auto-loading has a ceiling at all
 * Every surface that renders this list sits above the site footer, and the
 * footer is the only place that links the contact form, the terms, the privacy
 * policy and the affiliate disclosure. Unbounded infinite scroll keeps
 * appending as the reader nears the bottom, so the footer recedes every time
 * it comes into reach and is never actually reachable — readers reported
 * exactly that. Social timelines that scroll forever get away with it because
 * they put no footer under the list (their legal links live in a sidebar);
 * this layout does, so the list has to stop on its own at some point.
 *
 * @design Why a ceiling on items rather than removing infinite scroll
 * Most readers never scroll past the first few pages, and for them automatic
 * loading is strictly better than a button. Stopping after a fixed amount
 * keeps that for the common case and only asks a reader who is deliberately
 * digging further to press a button — after which the footer sits directly
 * below it. The ceiling counts rendered items, not requests: page size is set
 * by each surface (and by the loader's clamping), and an empty page — see
 * {@link EMPTY_PAGE_LIMIT} — should not use up the reader's allowance.
 *
 * @design Why the button stays once the ceiling is reached
 * Past the ceiling, every press loads one page and shows the button again
 * instead of resuming automatic loading. Resuming would put the reader back
 * into the state the ceiling exists to end: the footer receding on every
 * scroll.
 *
 * @design Why 40
 * Forty is four pages of the home feed's ten items. It follows Google Search's
 * continuous scrolling, which loaded four pages of results automatically on
 * mobile and then showed a "More results" button (six pages on desktop). Feed
 * cards are much taller than a search-result row, so
 * the mobile figure fits better than the desktop one. Google withdrew
 * continuous scrolling altogether in June 2024 and went back to numbered
 * pages, citing no significant gain in user satisfaction rather than any
 * problem with the button, so the figure is a starting point to tune by use,
 * not a standard.
 *
 * Source for the Google figures: Search Engine Land, "Google rolling out
 * continuous scroll on mobile" (October 2021) and "Google brings continuous
 * scroll to desktop search results" (December 2022).
 */
const AUTO_LOAD_ITEM_LIMIT = 40;

/**
 * How close, in CSS pixels, the sentinel may come to the bottom of the
 * viewport before the next page is requested. Shared by the
 * IntersectionObserver (as its `rootMargin`) and the scroll fallback so both
 * fire at the same point.
 */
const LOAD_AHEAD_PX = 400;

/**
 * How long the scroll fallback waits, once the sentinel is within reach, for
 * the IntersectionObserver to report it before loading the page itself. Long
 * enough to cover the observer's normal delivery delay of a frame or two
 * with a wide margin, short enough that a reader on a device whose observer
 * never fires waits only about half a second for the next page.
 */
const OBSERVER_GRACE_MS = 500;

export function FeedClient({
  initialItems,
  initialCursor,
  locale,
  showMoreLabel,
  loadMoreLabel,
  justNowLabel,
  scope = 'home',
  fetchPage,
  variant = 'feed',
  actionSize,
  ...rest
}: Props & PaginationSource) {
  const [items, setItems] = useState<FeedItem[]>(initialItems);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [isLoading, setIsLoading] = useState(false);
  const isLoadingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  /** Consecutive pages that rendered nothing; reset by any page that does. */
  const emptyStreakRef = useRef(0);
  const [autoLoadPaused, setAutoLoadPaused] = useState(false);
  const autoLoadEnabled = !autoLoadPaused && items.length < AUTO_LOAD_ITEM_LIMIT;

  // In `card` layout each item is a self-contained bordered card spaced by the
  // container's `space-y-3`; in `feed` layout items share a continuous list and
  // are separated by a `border-b` divider on their wrapper.
  const itemWrapperClass = variant === 'card' ? '' : 'border-b border-border last:border-b-0';

  const removeItem = useCallback((itemId: string) => {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
  }, []);

  const loadMore = useCallback(async () => {
    if (!cursor || isLoadingRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);
    try {
      const result = fetchPage ? await fetchPage(cursor) : await getFeed(cursor, undefined, scope);
      setItems((prev) => [...prev, ...result.items]);
      setCursor(result.nextCursor);

      // Stop auto-loading once enough pages in a row have rendered nothing —
      // see `EMPTY_PAGE_LIMIT`. A page that renders something clears the
      // streak and resumes scrolling, so a reader who presses the button back
      // into live rows does not see it again — unless the list has already
      // reached `AUTO_LOAD_ITEM_LIMIT`, which keeps the button on its own.
      if (result.items.length === 0) {
        emptyStreakRef.current += 1;
        if (emptyStreakRef.current >= EMPTY_PAGE_LIMIT) {
          setAutoLoadPaused(true);
        }
      } else {
        emptyStreakRef.current = 0;
        setAutoLoadPaused(false);
      }
    } catch (error) {
      // A failed page hands over to the button instead of leaving the reader
      // with nothing to do. The cursor stays where it was, so no state the
      // observer effect depends on changes: it keeps watching the sentinel
      // node that was unmounted while the page was loading, the new sentinel
      // is never observed, and scrolling silently stops loading anything.
      // Measured on production with one rejected request: three more scrolls
      // to the bottom fetched nothing. Retrying automatically would not help
      // either — a Vercel Bot Protection challenge, one cause of these
      // failures, only clears on a document load, so a loop would just
      // repeat the rejection. The button retries the same cursor on demand,
      // and a page that then renders something resumes auto-loading.
      setAutoLoadPaused(true);
      Sentry.captureException(error, { tags: { feature: 'feed', phase: 'load-more' } });
    } finally {
      isLoadingRef.current = false;
      setIsLoading(false);
    }
  }, [cursor, scope, fetchPage]);

  /**
   * Whether the IntersectionObserver has reported the CURRENT sentinel in
   * range. Reset whenever the observer is attached to a new sentinel, so the
   * scroll fallback judges each page on its own.
   */
  const observerFiredForSentinelRef = useRef(false);
  /**
   * Whether the observer has reported any sentinel on this mount. Sent with
   * the fallback's report: an observer that worked for page one and then went
   * silent points somewhere else than one that never fired at all.
   */
  const observerHasFiredRef = useRef(false);
  /** The fallback reports to Sentry once per mount, not on every scroll. */
  const fallbackReportedRef = useRef(false);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !cursor || !autoLoadEnabled) return;

    observerFiredForSentinelRef.current = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observerFiredForSentinelRef.current = true;
          observerHasFiredRef.current = true;
          loadMore();
        }
      },
      { rootMargin: `${LOAD_AHEAD_PX}px` }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, loadMore, autoLoadEnabled]);

  // Scroll fallback: measure the sentinel directly on scroll and, when it is
  // within reach and the observer has still not reported it after
  // `OBSERVER_GRACE_MS`, load the page itself. This is a permanent part of
  // auto-loading, not a stopgap: on some browsers the observer never fires
  // for this sentinel at all.
  //
  // Measured on production with Chrome 159 on an iPhone (iOS 27.2.1; an iPad
  // on iOS 27.0.1 showed the same symptom): within the grace period the
  // sentinel scrolled from 367px below the viewport to 181px from its top,
  // well inside the 812px-tall viewport, and the observer had not fired once
  // since the feed mounted, for that sentinel or any earlier one. Before this
  // fallback existed the feed stopped after its first page there, with
  // nothing reported as failing. Why the observer stays silent is not known:
  // a standalone page with the same zero-height sentinel and `rootMargin`
  // fired normally in the iOS 27 simulator's Safari, and Chrome on a device
  // was not tried with it.
  //
  // The warning below is sent the first time per mount that the fallback has
  // to step in, so Sentry counts which browsers and OS versions are affected
  // (a repeat of the same message in one tab is dropped by Sentry's Dedupe
  // integration, so the count is per page load, not per visit to the feed).
  //
  // Why it waits instead of loading at once: the observer delivers its
  // entries a frame or so after the scroll that brings the sentinel in, and a
  // fallback that loads on the same frame wins that race every time, so its
  // warning could not tell a broken observer from one that was about to fire.
  // After the grace period an unreported sentinel really is a miss; where the
  // observer works, the fallback never loads anything.
  //
  // Measured once per animation frame at most; `loadMore` itself ignores a
  // call while a page is in flight, so the observer and this never request
  // the same page twice.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !cursor || !autoLoadEnabled) return;

    let frame = 0;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const rescue = (top: number) => {
      grace = undefined;
      if (observerFiredForSentinelRef.current) return;
      if (!fallbackReportedRef.current) {
        fallbackReportedRef.current = true;
        Sentry.captureMessage(
          'feed observer missed the sentinel; scroll fallback loaded the page',
          {
            level: 'warning',
            tags: { feature: 'feed', phase: 'scroll-fallback' },
            extra: {
              graceMs: OBSERVER_GRACE_MS,
              observerFiredEarlierOnThisMount: observerHasFiredRef.current,
              sentinelTopWhenInReach: Math.round(top),
              sentinelTopNow: Math.round(el.getBoundingClientRect().top),
              innerHeight: window.innerHeight,
              visualViewportHeight: window.visualViewport?.height,
              scrollY: Math.round(window.scrollY),
              scrollHeight: document.documentElement.scrollHeight,
              sentinelConnected: el.isConnected,
              itemCount: items.length,
            },
          }
        );
      }
      void loadMore();
    };
    const check = () => {
      frame = 0;
      if (grace !== undefined || observerFiredForSentinelRef.current) return;
      const top = el.getBoundingClientRect().top;
      if (top - window.innerHeight > LOAD_AHEAD_PX) return;
      grace = setTimeout(() => rescue(top), OBSERVER_GRACE_MS);
    };
    const onScroll = () => {
      if (frame === 0) frame = window.requestAnimationFrame(check);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame !== 0) window.cancelAnimationFrame(frame);
      if (grace !== undefined) clearTimeout(grace);
    };
  }, [cursor, loadMore, autoLoadEnabled, items.length]);

  return (
    <div className={variant === 'card' ? 'space-y-3' : undefined} {...rest}>
      {items.map((item) => (
        <div key={item.id} className={itemWrapperClass}>
          <FeedCard
            item={item}
            locale={locale}
            showMoreLabel={showMoreLabel}
            justNowLabel={justNowLabel}
            variant={variant}
            actionSize={actionSize}
            onRemove={removeItem}
          />
        </div>
      ))}
      {isLoading && <FeedSkeleton />}
      {cursor && !isLoading && autoLoadEnabled && <div ref={sentinelRef} />}
      {cursor && !isLoading && !autoLoadEnabled && (
        // Looks like a text link, but stays a <button>: it appends to this list
        // in place and has no URL to go to, and an <a> without an href is
        // neither focusable nor announced as a link. The whole row is the
        // tap target (at least 48px tall); the underline sits on the label
        // only, so it reads as one link rather than a bar.
        <button
          type="button"
          onClick={loadMore}
          className={`group flex min-h-12 w-full items-center justify-center py-3 text-sm ${FOCUS_RING_CLASSES}`}
        >
          <span className="text-link-primary underline decoration-1 underline-offset-2 transition-colors group-hover:text-link-primary/80 group-hover:decoration-2">
            {loadMoreLabel}
          </span>
        </button>
      )}
    </div>
  );
}
