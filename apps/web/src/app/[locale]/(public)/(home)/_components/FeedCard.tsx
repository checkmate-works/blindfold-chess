import { ARTICLE_FEED_ENTITY_TYPE } from '@/lib/articles/constants';

import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';

import type { FeedItem } from '../_lib/types';
import { ArticleCard } from './ArticleCard';
import { ChallengeRankUpdateCard } from './ChallengeRankUpdateCard';
import { ChunkFeedCard } from './ChunkFeedCard';
import { GameFeedCard } from './GameFeedCard';
import { MemberJoinedCard } from './MemberJoinedCard';
import { PositionFeedCard } from './PositionFeedCard';
import { TopicPostCard } from './TopicPostCard';

type Props = {
  item: FeedItem;
  locale: string;
  showMoreLabel: string;
  justNowLabel: string;
  /**
   * ActivityCard layout forwarded to the underlying card: `'feed'` (divider
   * list, default — home feed) or `'card'` (stand-alone bordered card — topics
   * list). Only the entity types surfaced outside the home feed (`topic_post`,
   * `chunk`) honor it today.
   */
  variant?: 'feed' | 'card';
  /** Size variant for the footer engagement actions (like + comment counter), forwarded to each card's `PostFooter`. */
  actionSize?: EngagementCounterSize;
  /**
   * Drop this item from the surrounding list. Called by cards whose owner can
   * delete them in place (the arrival announcement); the list owns the items,
   * so the card cannot remove itself.
   */
  onRemove?: (itemId: string) => void;
};

export function FeedCard({
  item,
  locale,
  showMoreLabel,
  justNowLabel,
  variant,
  actionSize,
  onRemove,
}: Props) {
  switch (item.entityType) {
    case 'topic_post':
      return (
        <TopicPostCard
          post={item.data}
          locale={locale}
          showMoreLabel={showMoreLabel}
          justNowLabel={justNowLabel}
          variant={variant}
          actionSize={actionSize}
        />
      );
    case 'position':
      return (
        <PositionFeedCard
          data={item.data}
          locale={locale}
          justNowLabel={justNowLabel}
          actionSize={actionSize}
        />
      );
    case 'game':
      return (
        <GameFeedCard
          data={item.data}
          locale={locale}
          justNowLabel={justNowLabel}
          actionSize={actionSize}
        />
      );
    case 'chunk':
      return (
        <ChunkFeedCard
          data={item.data}
          createdAt={item.createdAt}
          locale={locale}
          justNowLabel={justNowLabel}
          variant={variant}
          actionSize={actionSize}
        />
      );
    case 'challenge_rank_update':
      return (
        <ChallengeRankUpdateCard
          feedItemId={item.id}
          data={item.data}
          createdAt={item.createdAt}
          locale={locale}
          justNowLabel={justNowLabel}
          actionSize={actionSize}
        />
      );
    case 'member_joined':
      return (
        <MemberJoinedCard
          feedItemId={item.id}
          data={item.data}
          createdAt={item.createdAt}
          locale={locale}
          justNowLabel={justNowLabel}
          actionSize={actionSize}
          onRemoved={onRemove ? () => onRemove(item.id) : undefined}
        />
      );
    case ARTICLE_FEED_ENTITY_TYPE:
      return (
        <ArticleCard
          data={item.data}
          createdAt={item.createdAt}
          locale={locale}
          justNowLabel={justNowLabel}
        />
      );
    default: {
      // Exhaustive over FeedItem. A new entity type is inserted into the
      // feed and counted by the cursor/pagination in `_lib/queries`, so
      // falling through to `null` here left a blank row in the list with no
      // error anywhere — the union has grown twice (chunk, game) already.
      const _exhaustive: never = item;
      void _exhaustive;
      return null;
    }
  }
}
