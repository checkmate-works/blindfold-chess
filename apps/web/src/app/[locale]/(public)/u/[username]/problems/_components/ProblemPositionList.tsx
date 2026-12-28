import type { LikeMeta } from '@/lib/db/like-queries';
import type { ReplyMeta } from '@/lib/db/reply-meta-queries';
import type { PublicPosition } from '@/lib/db/schema';
import { PORTABLE_ENGAGEMENT_NAMESPACE } from '@/lib/i18n/portable-engagement-namespace';
import { type PositionKind, getPositionKindDetailPath } from '@/lib/positions/kind';
import type { AuthorProfile } from '@/lib/users/author-profile';

import { PositionList } from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionList';
import type { Locale } from '@/app/[locale]/_lib/types';

type Props = {
  type: PositionKind;
  positions: PublicPosition[];
  /** Page-owner profile, reused for every row's avatar slot. */
  authorProfile: AuthorProfile;
  likeMetaMap: Map<string, LikeMeta>;
  replyMetaMap: Map<string, ReplyMeta>;
  currentPage: number;
  totalPages: number;
  locale: Locale;
  buildHref: (page: number) => string;
  justNowLabel: string;
  authorFallbackLabel: string;
  labels: {
    noProblems: string;
  };
};

/**
 * Single-type problem list for the `/problems/{puzzles,position-memory}`
 * pages. Unlike the old mixed-type ProfileProblems list, every row here is
 * the same type (the URL already says which), so no per-row type badge is
 * needed.
 */
export function ProblemPositionList({
  type,
  positions,
  authorProfile,
  likeMetaMap,
  replyMetaMap,
  currentPage,
  totalPages,
  locale,
  buildHref,
  justNowLabel,
  authorFallbackLabel,
  labels,
}: Props) {
  return (
    <div className="mt-4">
      <PositionList
        rows={positions.map((position) => ({ position, profile: authorProfile }))}
        likeMetaMap={likeMetaMap}
        replyMetaMap={replyMetaMap}
        detailHrefOf={(position) => getPositionKindDetailPath(type, position.id)}
        emptyLabel={labels.noProblems}
        i18nNamespace={PORTABLE_ENGAGEMENT_NAMESPACE}
        justNowLabel={justNowLabel}
        authorFallbackLabel={authorFallbackLabel}
        locale={locale}
        currentPage={currentPage}
        totalPages={totalPages}
        buildHref={buildHref}
      />
    </div>
  );
}
