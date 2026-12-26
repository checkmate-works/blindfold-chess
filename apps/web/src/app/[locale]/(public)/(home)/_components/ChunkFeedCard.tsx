'use client';

import { memo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { BoardThumbnail } from '@/lib/positions/ui/BoardThumbnail';
import { resolveAuthorName } from '@/lib/users/display-name';

import { toggleLike } from '@/app/[locale]/(public)/chunks/_actions/toggleLike';
import { buildChunkCommentsTabHref } from '@/app/[locale]/(public)/chunks/_lib/chunk-paths';
import { PostFooter } from '@/app/[locale]/(public)/topics/_components/PostFooter';
import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ActivityCard } from '@/app/[locale]/_components/ActivityCard';
import { CardAuthorAvatar } from '@/app/[locale]/_components/CardAuthorAvatar';
import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import { CARD_PERMALINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import type { ChunkFeedData } from '../_lib/types';

type Props = {
  data: ChunkFeedData;
  createdAt: string;
  locale: string;
  justNowLabel: string;
  /** ActivityCard layout: `'feed'` (divider list, default) or `'card'` (stand-alone card). */
  variant?: 'feed' | 'card';
  /** Size variant for the footer engagement actions (like + comment counter), forwarded to `PostFooter`. */
  actionSize?: EngagementCounterSize;
};

export const ChunkFeedCard = memo(function ChunkFeedCard({
  data,
  createdAt,
  locale,
  justNowLabel,
  variant,
  actionSize,
}: Props) {
  const tFeed = useTranslations('home.feed.chunk');
  const tCommon = useTranslations('Common');
  const { preferences } = useGamePreferences();
  const displayName = resolveAuthorName(data.author, { fallback: tCommon('anonymousUser') });
  const href = `/chunks/${data.slug}`;

  const time = (
    <time dateTime={createdAt}>
      {formatRelativeTime(new Date(createdAt), locale, justNowLabel)}
    </time>
  );

  return (
    <ActivityCard
      variant={variant}
      href={href}
      locale={locale}
      thumbnail={
        <BoardThumbnail
          fen={data.representativeFen}
          annotations={data.annotations}
          className="w-full h-full"
          boardTheme={preferences.boardTheme}
        />
      }
      author={<CardAuthorAvatar author={data.author} displayName={displayName} locale={locale} />}
      permalink={
        <HoverPrefetchIntlLink href={href} locale={locale} className={CARD_PERMALINK_CLASSES}>
          {time}
        </HoverPrefetchIntlLink>
      }
      footer={
        <PostFooter
          postId={data.id}
          locale={locale}
          topicKey={data.slug}
          likeMeta={data.likeMeta}
          replyMeta={data.replyMeta}
          toggleLikeAction={toggleLike}
          i18nNamespace="topics.chunks"
          // Comment icon opens the Comments tab scrolled to the tab bar; the
          // rest of the card keeps linking to the plain detail page (default
          // tab).
          postHref={buildChunkCommentsTabHref(data.slug)}
          actionSize={actionSize}
        />
      }
    >
      <p className="text-sm text-foreground mt-1">
        {data.kind === 'published' ? tFeed('action.published') : tFeed('action.created')}
      </p>
      <p className="text-base font-medium text-foreground mt-1 line-clamp-1">{data.title}</p>
    </ActivityCard>
  );
});
