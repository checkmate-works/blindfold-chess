'use client';

import { LikeToggleButton } from '@/app/[locale]/_components/LikeToggleButton';

import { toggleAnnouncementLikeAction } from '../_actions/toggleAnnouncementLike';

type Props = {
  slug: string;
  locale: string;
  initialLikeCount: number;
  initialLikedByMe: boolean;
};

/**
 * Heart toggle under an announcement body. Visitors who are not signed in can
 * like a public announcement. A members-only one is the exception: visitors
 * cannot read its body, so a like from them would only blur what the count
 * measures; the action answers `signInRequired` and the shared like hook turns
 * that into the sign-in prompt. Members like either kind as before.
 */
export function AnnouncementLikeButton({
  slug,
  locale,
  initialLikeCount,
  initialLikedByMe,
}: Props) {
  return (
    <LikeToggleButton
      initialLikeCount={initialLikeCount}
      initialLikedByMe={initialLikedByMe}
      onToggle={() => toggleAnnouncementLikeAction(slug, locale)}
      i18nNamespace="announcementLike"
    />
  );
}
