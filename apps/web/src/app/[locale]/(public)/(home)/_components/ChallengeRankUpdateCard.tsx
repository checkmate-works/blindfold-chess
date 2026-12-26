'use client';

import { memo } from 'react';

import { MedalMark, TrophyMark, isMedalRank } from '@/app/_components/ToneIcons';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { resolveAuthorName } from '@/lib/users/display-name';

import { getLeaderboardIcon } from '@/app/[locale]/(public)/leaderboard/_lib/icons';
import {
  type LeaderboardModule,
  moduleToSlug,
} from '@/app/[locale]/(public)/leaderboard/_lib/types';
import { LikeButton } from '@/app/[locale]/(public)/topics/_components/LikeButton';
import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { ActivityCard } from '@/app/[locale]/_components/ActivityCard';
import { CardAuthorAvatar } from '@/app/[locale]/_components/CardAuthorAvatar';
import type { EngagementCounterSize } from '@/app/[locale]/_components/EngagementCounter';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { CARD_PERMALINK_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { toggleRankUpdateLikeAction } from '../_actions/rankUpdateLike';
import type { ChallengeRankUpdateData } from '../_lib/types';

/** Ranks below the podium that still get a mark after the sentence. */
const LAST_NUMBERED_RANK = 10;

/**
 * The rank reached, after the sentence: a medal for the podium, the plain
 * number in a small tile for 4th–10th, nothing below. The medal is read out
 * as "Rank N"; the tile's number reads as itself.
 */
function RankMark({ rank }: { rank: number }) {
  if (isMedalRank(rank)) {
    return (
      <MedalMark
        rank={rank}
        size={18}
        label={`Rank ${rank}`}
        className="ml-1 inline align-[-3px]"
      />
    );
  }
  if (rank <= LAST_NUMBERED_RANK) {
    return (
      <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded bg-muted px-1 text-xs font-semibold tabular-nums text-muted-foreground">
        {rank}
      </span>
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

type Props = {
  /** The feed row's id — what a like on the card targets. */
  feedItemId: string;
  data: ChallengeRankUpdateData;
  createdAt: string;
  locale: string;
  justNowLabel: string;
  actionSize?: EngagementCounterSize;
};

export const ChallengeRankUpdateCard = memo(function ChallengeRankUpdateCard({
  feedItemId,
  data,
  createdAt,
  locale,
  justNowLabel,
  actionSize,
}: Props) {
  const tFeed = useTranslations('home.feed.rankUpdate');
  const tLeaderboard = useTranslations('leaderboard');
  const displayName = resolveAuthorName(data.actor, { fallback: data.actor.username });
  const moduleSlug = moduleToSlug(data.menuType as LeaderboardModule);
  const href = `/leaderboard/score/all-time/${moduleSlug}/${data.leaderboardKey}`;
  // leaderboard.module.<ChallengeMenuType>: leaderboard.module.coordinate_quiz, leaderboard.module.legal_moves, leaderboard.module.square_colors, leaderboard.module.diagonal_quiz, leaderboard.module.board_symmetry, leaderboard.module.route_planner (CHALLENGE_MENU_TYPES)
  const moduleName = tLeaderboard(`module.${data.menuType}` as Parameters<typeof tLeaderboard>[0]);

  // leaderboard.setting.<ChallengeMenuType>.<leaderboardKey> (LEADERBOARD_KEYS): leaderboard.setting.coordinate_quiz.white / .black / .random, leaderboard.setting.legal_moves.king / .queen / .rook / .bishop / .knight / .random, leaderboard.setting.route_planner.knight / .bishop, leaderboard.setting.square_colors.default, leaderboard.setting.board_symmetry.default
  const label =
    data.leaderboardKey === 'default'
      ? moduleName
      : `${moduleName} — ${tLeaderboard(`setting.${data.menuType}.${data.leaderboardKey}` as Parameters<typeof tLeaderboard>[0])}`;

  const icon = getLeaderboardIcon(data.menuType as LeaderboardModule, data.leaderboardKey, 'lg');

  const thumbnail = (
    <div className="relative flex items-center justify-center w-full h-full">
      <div className="flex items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-muted">
        {icon}
      </div>
      <TrophyMark size={20} className="absolute right-0 bottom-0 z-10 sm:h-6 sm:w-6" />
    </div>
  );

  return (
    <ActivityCard
      href={href}
      locale={locale}
      thumbnail={thumbnail}
      thumbnailClassName="flex items-center justify-center"
      author={<CardAuthorAvatar author={data.actor} displayName={displayName} locale={locale} />}
      permalink={
        <HoverPrefetchIntlLink href={href} locale={locale} className={CARD_PERMALINK_CLASSES}>
          <time dateTime={createdAt}>
            {formatRelativeTime(new Date(createdAt), locale, justNowLabel)}
          </time>
        </HoverPrefetchIntlLink>
      }
      footer={
        <div className="flex items-center gap-4 mt-3 pt-3 border-t border-border">
          <LikeButton
            postId={feedItemId}
            locale={locale}
            topicKey=""
            initialLikeCount={data.likeMeta.likeCount}
            initialLikedByMe={data.likeMeta.likedByMe}
            toggleLikeAction={toggleRankUpdateLikeAction}
            i18nNamespace="home.feed.rankUpdate"
            size={actionSize}
          />
        </div>
      }
    >
      <span className="inline-flex items-center self-start px-1.5 py-0.5 rounded text-xs font-semibold bg-muted text-muted-foreground">
        {label}
      </span>
      <p className="text-sm text-foreground mt-1">
        {data.isNewEntry ? tFeed('newEntry') : tFeed('improved')}
        <RankMark rank={data.rank} />
      </p>
    </ActivityCard>
  );
});
