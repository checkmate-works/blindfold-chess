import type { ComponentProps, ReactNode } from 'react';

import { EMPTY_LIKE_META, type LikeMeta } from '@/lib/db/like-queries';
import { EMPTY_REPLY_META, type ReplyMeta } from '@/lib/db/reply-meta-queries';
import type { PublicPosition } from '@/lib/db/schema';
import type { AuthorProfile } from '@/lib/users/author-profile';

import { PaginationNav } from '@/app/[locale]/_components/PaginationNav';

import { toggleLike } from '../_actions/toggleLike';
import { PositionListCard } from './PositionListCard';

type Props = {
  rows: readonly { position: PublicPosition; profile: AuthorProfile | null }[];
  likeMetaMap: ReadonlyMap<string, LikeMeta>;
  replyMetaMap: ReadonlyMap<string, ReplyMeta>;
  /** The page a position opens, without the locale prefix. */
  detailHrefOf: (position: PublicPosition) => string;
  /** Shown instead of the cards when the page has none. */
  emptyLabel: string;
  /** Controls drawn on a card, e.g. the owner's edit link. */
  renderActions?: (position: PublicPosition) => ReactNode;
} & Pick<
  ComponentProps<typeof PositionListCard>,
  'i18nNamespace' | 'justNowLabel' | 'authorFallbackLabel'
> &
  ComponentProps<typeof PaginationNav>;

/**
 * One page of positions as cards, with the pagination under them: the public
 * lists, a position's forks, the member's own problems and the ones on a
 * profile. A position missing from a meta map has no likes or replies yet.
 */
export function PositionList({
  rows,
  likeMetaMap,
  replyMetaMap,
  detailHrefOf,
  emptyLabel,
  renderActions,
  i18nNamespace,
  justNowLabel,
  authorFallbackLabel,
  ...pagination
}: Props) {
  return (
    <>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-center py-8">{emptyLabel}</p>
      ) : (
        <div className="space-y-3">
          {rows.map(({ position, profile }) => (
            <PositionListCard
              key={position.id}
              position={position}
              profile={profile}
              likeMeta={likeMetaMap.get(position.id) ?? EMPTY_LIKE_META}
              replyMeta={replyMetaMap.get(position.id) ?? EMPTY_REPLY_META}
              detailHref={detailHrefOf(position)}
              i18nNamespace={i18nNamespace}
              toggleLikeAction={toggleLike}
              justNowLabel={justNowLabel}
              authorFallbackLabel={authorFallbackLabel}
              locale={pagination.locale}
              actions={renderActions?.(position)}
            />
          ))}
        </div>
      )}

      <PaginationNav {...pagination} />
    </>
  );
}
