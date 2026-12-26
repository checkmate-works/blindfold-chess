'use client';

import Image from 'next/image';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FaRegComment } from 'react-icons/fa';

import type { LikeMeta } from '@/lib/db/like-queries';
import type { ReplyMeta } from '@/lib/db/reply-meta-queries';

import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import {
  EngagementCounter,
  engagementIconClass,
} from '@/app/[locale]/_components/EngagementCounter';
import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';

import type { ToggleLikeAction } from '../_lib/action-types';
import { LikeButton } from './LikeButton';

type Props = {
  postId: string;
  locale: string;
  topicKey: string;
  likeMeta: LikeMeta;
  replyMeta: ReplyMeta;
  toggleLikeAction: ToggleLikeAction;
  i18nNamespace: string;
  /**
   * Per-post detail page URL. When provided, the comment icon + count becomes
   * a Link to this URL — the primary "Reply" / "View replies" affordance on
   * any list view (e.g. squares, openings, chunks, position-memory, puzzle
   * parent pages). Without it the icon falls back to a non-interactive label,
   * preserving prior behavior at call sites that haven't opted in.
   */
  postHref?: string;
  /** Size variant for the footer engagement actions (like button + comment counter). */
  actionSize?: EngagementCounterSize;
};

export function PostFooter({
  postId,
  locale,
  topicKey,
  likeMeta,
  replyMeta,
  toggleLikeAction,
  i18nNamespace,
  postHref,
  actionSize,
}: Props) {
  const t = useTranslations(i18nNamespace);
  const tTopics = useTranslations('topics');
  const tCommon = useTranslations('Common');

  // Replies affordance: when a `postHref` is provided, the comment icon +
  // count opens the post detail page where the reader can read the thread
  // and post a reply. Aria-label is namespace-agnostic so screen readers
  // get the same "Reply" cue across every topic type.
  const replyIcon = (
    <EngagementCounter
      icon={<FaRegComment className={engagementIconClass(actionSize)} />}
      count={replyMeta.replyCount}
      size={actionSize}
    />
  );

  return (
    <div className="flex items-center gap-4 mt-3 pt-3 border-t border-border">
      <LikeButton
        postId={postId}
        locale={locale}
        topicKey={topicKey}
        initialLikeCount={likeMeta.likeCount}
        initialLikedByMe={likeMeta.likedByMe}
        toggleLikeAction={toggleLikeAction}
        i18nNamespace={i18nNamespace}
        size={actionSize}
      />

      {postHref ? (
        <HoverPrefetchIntlLink
          href={postHref}
          locale={locale}
          aria-label={tTopics('replyAriaLabel')}
          className="flex items-center text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          {replyIcon}
        </HoverPrefetchIntlLink>
      ) : (
        <div className="flex items-center text-muted-foreground">{replyIcon}</div>
      )}

      {replyMeta.replyCount > 0 && (
        <div className="flex items-center gap-3 ml-auto">
          <div className="flex -space-x-2">
            {replyMeta.repliers.map((replier, i) => {
              // The query layer leaves an unnamed commenter as `null` so the
              // word is chosen here, in the viewer's language, rather than
              // baked into the SELECT.
              const replierName = replier.displayName ?? tCommon('anonymousUser');
              return replier.avatarUrl ? (
                <Image
                  key={i}
                  src={replier.avatarUrl}
                  alt={replierName}
                  width={24}
                  height={24}
                  className="rounded-full border-2 border-card object-cover w-6 h-6"
                  // Pre-resized 256×256 WebP at upload; bypass Vercel optimization.
                  unoptimized
                />
              ) : (
                <div
                  key={i}
                  className="w-6 h-6 rounded-full bg-muted border-2 border-card flex items-center justify-center"
                >
                  <span className="text-[10px] text-muted-foreground">
                    {replierName.charAt(0).toUpperCase()}
                  </span>
                </div>
              );
            })}
            {replyMeta.uniqueReplierCount > replyMeta.repliers.length && (
              <div className="w-6 h-6 rounded-full bg-muted border-2 border-card flex items-center justify-center">
                <span className="text-[10px] text-muted-foreground">
                  +{replyMeta.uniqueReplierCount - replyMeta.repliers.length}
                </span>
              </div>
            )}
          </div>
          {replyMeta.latestReplyAt && (
            <span className="hidden sm:inline text-xs text-muted-foreground">
              {t('newReply', {
                time: formatRelativeTime(replyMeta.latestReplyAt, locale, t('justNow')),
              })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
