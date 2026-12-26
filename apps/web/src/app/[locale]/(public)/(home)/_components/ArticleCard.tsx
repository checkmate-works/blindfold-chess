'use client';

import { memo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FiFileText } from 'react-icons/fi';

import { resolveAuthorName } from '@/lib/users/display-name';

import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ActivityCard } from '@/app/[locale]/_components/ActivityCard';
import { CardAuthorAvatar } from '@/app/[locale]/_components/CardAuthorAvatar';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { CARD_PERMALINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import type { ArticleFeedData } from '../_lib/types';

type Props = {
  data: ArticleFeedData;
  createdAt: string;
  locale: string;
  justNowLabel: string;
};

/**
 * Feed card announcing that a member published an article. The whole card
 * opens the article (`/{locale}/articles/{slug}`); it shows the one-line
 * announcement, the title and the excerpt.
 *
 * Deliberately has no footer: the feed row is announced once, on the first
 * publish, and likes or comments on it would belong to the article page rather
 * than to this row, so the card carries no like button or reply counter.
 *
 * A null `author` (deleted or private profile) is drawn as the anonymous
 * author, like the other content cards.
 */
export const ArticleCard = memo(function ArticleCard({
  data,
  createdAt,
  locale,
  justNowLabel,
}: Props) {
  const t = useTranslations('memberJoinedCard');
  const tCommon = useTranslations('Common');
  const displayName = resolveAuthorName(data.author, { fallback: tCommon('anonymousUser') });
  const href = `/articles/${data.slug}`;

  return (
    <ActivityCard
      href={href}
      locale={locale}
      thumbnail={<ArticleThumbnail />}
      thumbnailClassName="flex items-center justify-center"
      author={<CardAuthorAvatar author={data.author} displayName={displayName} locale={locale} />}
      permalink={
        <HoverPrefetchIntlLink href={href} locale={locale} className={CARD_PERMALINK_CLASSES}>
          <time dateTime={createdAt}>
            {formatRelativeTime(new Date(createdAt), locale, justNowLabel)}
          </time>
        </HoverPrefetchIntlLink>
      }
    >
      <p className="text-sm text-foreground mt-1">{t('articlePublished')}</p>
      <p className="text-base font-medium text-foreground mt-1 line-clamp-2">{data.title}</p>
      {data.excerpt && (
        <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{data.excerpt}</p>
      )}
    </ActivityCard>
  );
});

function ArticleThumbnail() {
  return (
    <div className="flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-muted">
      <FiFileText className="h-8 w-8 sm:h-10 sm:w-10 text-primary" aria-hidden="true" />
    </div>
  );
}
