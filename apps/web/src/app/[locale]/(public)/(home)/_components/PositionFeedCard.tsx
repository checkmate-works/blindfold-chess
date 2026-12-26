'use client';

import { memo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { PORTABLE_ENGAGEMENT_NAMESPACE } from '@/lib/i18n/portable-engagement-namespace';
import { getPositionDetailPath } from '@/lib/positions/routes';
import { BoardThumbnail } from '@/lib/positions/ui/BoardThumbnail';
import { resolveAuthorName } from '@/lib/users/display-name';

import { toggleLike } from '@/app/[locale]/(public)/practice/(free-play)/_actions/toggleLike';
import { PostFooter } from '@/app/[locale]/(public)/topics/_components/PostFooter';
import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ActivityCard } from '@/app/[locale]/_components/ActivityCard';
import { CardAuthorAvatar } from '@/app/[locale]/_components/CardAuthorAvatar';
import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import { CARD_PERMALINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import type { PositionFeedData } from '../_lib/types';

type Props = {
  data: PositionFeedData;
  locale: string;
  justNowLabel: string;
  /** Size variant for the footer engagement actions (like + comment counter), forwarded to `PostFooter`. */
  actionSize?: EngagementCounterSize;
};

export const PositionFeedCard = memo(function PositionFeedCard({
  data,
  locale,
  justNowLabel,
  actionSize,
}: Props) {
  const tFeed = useTranslations('home.feed.position');
  const tCommon = useTranslations('Common');
  const { preferences } = useGamePreferences();
  const displayName = resolveAuthorName(data.author, { fallback: tCommon('anonymousUser') });
  // Resolve the correct detail-page path based on the position's `type`.
  // Returns `null` for types without a detail page (e.g. `sequence`), in
  // which case the permalink slot renders a non-link <time>.
  const href = getPositionDetailPath(data.type, data.id);

  const time = (
    <time dateTime={data.createdAt}>
      {formatRelativeTime(new Date(data.createdAt), locale, justNowLabel)}
    </time>
  );

  return (
    <ActivityCard
      href={href}
      locale={locale}
      thumbnail={
        <BoardThumbnail
          fen={data.fen}
          className="w-full h-full"
          boardTheme={preferences.boardTheme}
        />
      }
      author={<CardAuthorAvatar author={data.author} displayName={displayName} locale={locale} />}
      permalink={
        href ? (
          <HoverPrefetchIntlLink href={href} locale={locale} className={CARD_PERMALINK_CLASSES}>
            {time}
          </HoverPrefetchIntlLink>
        ) : (
          time
        )
      }
      footer={
        href ? (
          <PostFooter
            postId={data.id}
            locale={locale}
            topicKey={data.id}
            likeMeta={data.likeMeta}
            replyMeta={data.replyMeta}
            toggleLikeAction={toggleLike}
            i18nNamespace={PORTABLE_ENGAGEMENT_NAMESPACE}
            // Comment icon additionally scrolls to the Comments section
            // (`id="comments"` on the page's SectionTitle); the rest of the
            // card keeps linking to the plain detail page.
            postHref={`${href}#comments`}
            actionSize={actionSize}
          />
        ) : undefined
      }
    >
      <p className="text-sm text-foreground mt-1">{tFeed('action')}</p>
    </ActivityCard>
  );
});
