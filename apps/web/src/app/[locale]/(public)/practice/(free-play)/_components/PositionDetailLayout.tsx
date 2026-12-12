import type { ReactNode } from 'react';

import { PageLayout, ScrollToHashOnMount } from '@/app/[locale]/_components';
import type { BreadcrumbItem } from '@/app/[locale]/_components/Breadcrumb';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  /** Page title shown above the panel. */
  title: string;
  locale: Locale;
  /**
   * The position itself: the board, its description and the related tags.
   * The wide left column on a desktop, and the top of the page on a phone.
   */
  children: ReactNode;
  /**
   * What a reader does with the position and where they go next: the play
   * actions, the author and likes, the other positions. The narrow right
   * column on a desktop; on a phone it follows `children`.
   *
   * Omitted, the page is one column as wide as the panel: the exam's memory
   * problem keeps its running session and verdict in this shell, and a
   * session needs the whole width, where a third of the panel would stay
   * empty beside it.
   */
  aside?: ReactNode;
  /**
   * The comments, under `children` in the left column on a desktop and
   * after `aside` on a phone. Without `aside`, under `children`.
   *
   * Passed as sibling blocks (title, composer, sort control, thread), not
   * one box, so its cell spaces them with `space-y-6` as the single-column
   * flow does; without it they sit flush against each other.
   */
  discussion?: ReactNode;
  /** Breadcrumb items rendered at the bottom of the panel. */
  breadcrumbItems: BreadcrumbItem[];
  /**
   * Optional sub-line shown directly under the H1 (above the panel). Used
   * for GitHub-style "forked from …" provenance notes that should sit with
   * the heading rather than be buried in the content area.
   */
  headerNote?: ReactNode;
};

/**
 * For the secondary buttons of the narrow column's play section ("Just
 * memorize this position", "New game from here"). The column is a third of
 * the panel, about 234px, because the board beside it is sized as an AI
 * game's; at the large button's 16px and 24px side padding the longer
 * labels wrapped onto two lines. From `lg`, where the column is narrow, they
 * take 14px text and 12px padding, which leaves about 188px for a label.
 * The four locales' labels are worded to fit it (the longest, Spanish
 * "Solo memorizar la posición", is about 177px); a longer translation
 * would wrap there. The primary button keeps its size, as the one to press.
 */
export const ASIDE_SECONDARY_BUTTON_CLASS = 'lg:px-3 lg:text-sm';

/**
 * Shared page-shell for free-play position detail screens
 * (`position-memory/[id]` and `puzzle/[id]`).
 *
 * On a desktop (`lg`) it is the AI game's two columns, two thirds and one
 * third (`PlayClient`): the board leads the wide column as it does there,
 * with what the page says about the position under it and the comments
 * below that, and the narrow column holds the actions, the author and the
 * other positions, the way a video page keeps "up next" beside the video.
 * That also puts the start button beside the board, in the first view,
 * where a single column pushed it under a board as wide as the panel.
 *
 * On a phone the three parts stack in source order, which is the page's
 * single-column order: position, actions and author and other positions,
 * comments. The second grid row is `1fr` so the comments start right under
 * the position even when the narrow column runs longer than it: an item
 * spanning a flexible row does not size the `auto` row above it.
 *
 * Wraps `PageLayout`. The variable
 * parts (board renderer, action buttons, comment-tree configuration, author
 * attribution, i18n namespaces) stay at the call site where each detail page
 * resolves its own translations. This avoids pushing a wide prop surface onto
 * the layout while still removing the shell-level duplication.
 */
export function PositionDetailLayout({
  title,
  locale,
  children,
  aside,
  discussion,
  breadcrumbItems,
  headerNote,
}: Props) {
  return (
    <PageLayout title={title} locale={locale} breadcrumb={breadcrumbItems} headerNote={headerNote}>
      <ScrollToHashOnMount />
      {aside === undefined ? (
        <div className="space-y-6">
          {children}
          {discussion}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:grid-rows-[auto_1fr] lg:gap-x-8">
          <div className="min-w-0 space-y-6 lg:col-span-2">{children}</div>
          <div className="min-w-0 space-y-6 lg:col-start-3 lg:row-span-2 lg:row-start-1">
            {aside}
          </div>
          <div className="min-w-0 space-y-6 lg:col-span-2 lg:col-start-1 lg:row-start-2">
            {discussion}
          </div>
        </div>
      )}
    </PageLayout>
  );
}
