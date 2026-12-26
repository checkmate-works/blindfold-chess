import { getTranslations } from 'next-intl/server';

import { FaLightbulb } from 'react-icons/fa';
import { FiClock } from 'react-icons/fi';

import {
  countEditRequestsForPosition,
  countPendingEditRequestsForPosition,
} from '@/lib/position-edit-requests/queries';
import { getPositionDetailPath } from '@/lib/positions/routes';
import type { PositionType } from '@/lib/positions/types';

import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

type SuggestLinkProps = {
  positionId: string;
  positionType: PositionType;
  /** Authenticated viewer's id; null when signed out. */
  viewerId: string | null;
  /** Position owner's id (positions.user_id is NOT NULL). */
  ownerId: string | null;
  locale: Locale;
};

/** The summary link is role-independent, so it needs no viewer / owner id. */
type SummaryLinkProps = {
  positionId: string;
  positionType: PositionType;
  locale: Locale;
};

/** `null` for a type without a detail page, which has no suggestions page either. */
function suggestionsPath(positionType: PositionType, id: string): string | null {
  const detailPath = getPositionDetailPath(positionType, id);
  return detailPath && `${detailPath}/suggestions`;
}

/**
 * "Suggest a pattern" entry point into the chunk-link edit-suggestion
 * workflow, rendered inside the expanded "Useful patterns" section on a
 * position detail page (the `RelatedTags` `action` slot). Replaces the
 * former amber `PositionEditRequestCallout` banner — the suggestion
 * affordance now lives where the suggested content itself appears, instead
 * of shouting from its own box. Styled as a centered text link (with an
 * emoji for presence) rather than a button, so it never competes with the
 * primary "Start solving" CTA directly below the section. Hidden for the
 * owner (they edit directly); signed-out visitors land on the dedicated
 * submission-form page, which handles the sign-in prompt.
 */
export async function PositionEditRequestSuggestLink({
  positionId,
  positionType,
  viewerId,
  ownerId,
  locale,
}: SuggestLinkProps) {
  const href = suggestionsPath(positionType, positionId);
  if (!href) return null;

  const isOwner = !!viewerId && viewerId === ownerId;
  if (isOwner) return null;

  const t = await getTranslations({ locale, namespace: 'practice.positionEditRequests' });

  return (
    <div className="text-center">
      <HoverPrefetchIntlLink
        href={`${href}/new` as '/practice/position-memory/[id]/suggestions/new'}
        locale={locale}
        className={`inline-flex items-center gap-1.5 text-sm ${TEXT_LINK_CLASSES}`}
      >
        <FaLightbulb className="h-3.5 w-3.5" aria-hidden="true" />
        {t('suggestCta')}
      </HoverPrefetchIntlLink>
    </div>
  );
}

/**
 * Quiet "Suggestions (n)" link into the review queue, slotted into the like
 * row (right-aligned). Shown to every viewer, at any count:
 *
 * - For the owner it is the only on-page route to the queue (the former
 *   amber review banner is gone), including at zero, where nothing else
 *   would hint that the feature exists.
 * - For everyone else it is the only route to the *list*: the sibling
 *   `PositionEditRequestSuggestLink` goes straight to the submission form,
 *   and it lives inside the collapsed `RelatedTags` section, so without
 *   this link a visitor could neither read what others have already
 *   suggested nor see that suggestions exist at all.
 *
 * The amber pending badge stays owner-oriented in spirit but is count-driven,
 * so it simply appears whenever something is awaiting review.
 *
 * `ml-auto` keeps it pinned to the right even when a narrow viewport wraps
 * it onto its own line.
 *
 * Named `Summary`, not `History` — the position's own content-edit history
 * lives at a separate `/history` page (`PositionContentHistoryLink`); this
 * component only counts tag suggestions from other users, a distinct
 * moderation queue.
 *
 * All counts are `cache()`-wrapped, so sharing queries with the sibling
 * `PositionEditRequestSuggestLink` costs no extra DB round-trips.
 */
export async function PositionEditRequestSummaryLink({
  positionId,
  positionType,
  locale,
}: SummaryLinkProps) {
  const href = suggestionsPath(positionType, positionId);
  if (!href) return null;

  const [pendingCount, totalCount, t] = await Promise.all([
    countPendingEditRequestsForPosition(positionId),
    countEditRequestsForPosition(positionId),
    getTranslations({ locale, namespace: 'practice.positionEditRequests' }),
  ]);

  return (
    <HoverPrefetchIntlLink
      href={href as '/practice/position-memory/[id]/suggestions'}
      locale={locale}
      className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
    >
      <FiClock className="h-3 w-3" aria-hidden />
      {t('callout.suggestionsLink', { count: totalCount })}
      {pendingCount > 0 && (
        <span className="inline-flex items-center justify-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
          {t('pendingCount', { count: pendingCount })}
        </span>
      )}
    </HoverPrefetchIntlLink>
  );
}
