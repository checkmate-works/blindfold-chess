'use client';

import { useState } from 'react';
import type { ComponentProps, MouseEvent, TouchEvent } from 'react';

import Link from 'next/link';

type Props = ComponentProps<typeof Link>;

type PointerHandlers = {
  onMouseEnter?: (event: MouseEvent<HTMLAnchorElement>) => void;
  onTouchStart?: (event: TouchEvent<HTMLAnchorElement>) => void;
};

/** The `prefetch` value and the pointer handlers that `HoverPrefetchLink` and `HoverPrefetchIntlLink` spread. */
export function usePrefetchOnIntent({ onMouseEnter, onTouchStart }: PointerHandlers) {
  const [intent, setIntent] = useState(false);

  return {
    prefetch: intent ? null : false,
    onMouseEnter: (event: MouseEvent<HTMLAnchorElement>) => {
      setIntent(true);
      onMouseEnter?.(event);
    },
    onTouchStart: (event: TouchEvent<HTMLAnchorElement>) => {
      setIntent(true);
      onTouchStart?.(event);
    },
  };
}

/**
 * A `<Link>` that prefetches on pointer intent instead of on entering the
 * viewport.
 *
 * @design Why not just `prefetch={false}`
 * Next's default prefetches every link the moment it scrolls into view, which
 * for always-mounted chrome means the whole menu is prefetched on every page
 * load to serve the one link that eventually gets clicked — and for a dynamic
 * destination each of those costs an Edge auth round trip plus a partial
 * render. `prefetch={false}` removes that, but it disables prefetching
 * outright: there is no hover fallback, so every click then pays a full round
 * trip. Use this component where both matter — chrome that is mounted
 * everywhere yet is the primary way users navigate.
 *
 * @design Why cards that link to a detail page use it too
 * A prefetch of a dynamic route runs that route's `generateMetadata`, and a
 * `loading.tsx` does not prevent it. Detail pages read their row there for the
 * title, so a list of cards costs one or two database queries per card in
 * view, before anyone clicks. Multiplied by a crawler that opens many pages at
 * once in a real browser, that helped fill the session pooler (`EMAXCONNSESSION`;
 * on 2026-12-25 prefetches were 470 of a crawler's 512 requests). A route
 * whose metadata reads nothing, or reads through `unstable_cache`, costs a
 * function invocation but no query.
 *
 * Passing `null` (rather than `true`) once intent is seen restores Next's
 * default strategy for that link, so a dynamic route still gets the partial
 * prefetch up to its nearest `loading.tsx` rather than a full-payload one.
 * This is Next's documented hover-prefetch pattern; see the "Disabled
 * Prefetch" section of `01-app/02-guides/prefetching.md` in the `next` package.
 */
export function HoverPrefetchLink({ onMouseEnter, onTouchStart, ...props }: Props) {
  return <Link {...props} {...usePrefetchOnIntent({ onMouseEnter, onTouchStart })} />;
}
