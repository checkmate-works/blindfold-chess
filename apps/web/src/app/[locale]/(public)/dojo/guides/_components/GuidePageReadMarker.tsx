'use client';

import { useEffect } from 'react';

import type { RankSlug } from '@/lib/db/data/ranks';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';
import { useInView } from '@/app/[locale]/_hooks/use-in-view';

import { markGuidePageRead } from '../_actions/markGuidePageRead';

/**
 * The pages this tab has already reported, per user, so reading a page
 * again (paging back and forth) does not spend another call of the
 * per-user rate limit on a page the server already has. A failed call
 * takes its page out again, so the next view retries it.
 */
const reported = new Set<string>();

type Props = {
  rank: RankSlug;
  /** 1-based, counted over the whole guide (`guideStepPage` for chapters). */
  page: number;
};

/**
 * Marks a guide page read for the dojo's learn stage once the reader has
 * reached the end of its text: an empty marker placed after the page's
 * paragraphs, reported when it scrolls into view.
 *
 * @description
 * The app marks a page read when the player moves past it with Next, and
 * the last page when they press its done button. A web page has neither
 * gate (its pages are links a reader may open in any order, and the last
 * page has no done button), so the nearest equivalent is "got to the end
 * of this page's text", which also covers the last page. A page short
 * enough to fit on screen counts on opening, as a Next tapped at once does
 * in the app.
 *
 * Signed out, nothing is reported: the web keeps no guest record
 * (`markGuidePageRead` in `@/lib/dojo/guide-reading`). The guide routes are
 * static, so the viewer is known only here, after hydration, and the
 * recording is a Server Action.
 *
 * Give it a `key` of the rank and page: `useInView` reports once per
 * mount, so a page reached by client-side navigation needs a fresh one.
 */
export function GuidePageReadMarker({ rank, page }: Props) {
  const { user, isLoading } = useAuth();
  const { ref, inView } = useInView();
  const userId = isLoading ? undefined : user?.id;

  useEffect(() => {
    if (!inView || userId === undefined) return;
    const key = `${userId}|${rank}|${page}`;
    if (reported.has(key)) return;
    reported.add(key);
    markGuidePageRead(rank, page)
      .then((result) => {
        if (result.status !== 'recorded') reported.delete(key);
      })
      .catch(() => {
        // Not load-bearing: the page stays unread and the next view retries.
        reported.delete(key);
      });
  }, [inView, userId, rank, page]);

  return <div ref={ref} aria-hidden="true" data-testid="guide-page-read-marker" />;
}
