'use client';

import { useOptimistic, useState, useTransition } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { IdentifiedAuthorProfile } from '@/lib/users/author-profile';
import { resolveAuthorName } from '@/lib/users/display-name';

import { toggleFollow } from '@/app/[locale]/(public)/u/[username]/_actions/toggleFollow';
import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { UserCard } from '@/app/[locale]/_components/UserCard';
import { useToast } from '@/app/[locale]/_contexts/ToastContext';

type FollowingUser = IdentifiedAuthorProfile;

type Props = {
  initialList: FollowingUser[];
  locale: string;
};

export function FollowingList({ initialList, locale }: Props) {
  const t = useTranslations('MypageFollowing');
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [optimisticList, removeFromList] = useOptimistic(
    initialList,
    (current, removedUsername: string) => current.filter((u) => u.username !== removedUsername)
  );
  const [confirmTarget, setConfirmTarget] = useState<FollowingUser | null>(null);

  const handleUnfollow = (user: FollowingUser) => {
    setConfirmTarget(user);
  };

  const handleConfirm = () => {
    if (!confirmTarget) return;

    const username = confirmTarget.username;
    setConfirmTarget(null);

    startTransition(async () => {
      removeFromList(username);
      // A failed unfollow brings the member back into the list when this
      // transition ends; without a word that looks like a glitch.
      const unfollowed = await toggleFollow(username, locale).then(
        (result) => !('error' in result),
        () => false
      );
      if (!unfollowed) showToast(t('unfollowError'), 'error');
    });
  };

  const handleCancel = () => {
    setConfirmTarget(null);
  };

  if (optimisticList.length === 0) {
    return <p className="text-muted-foreground">{t('empty')}</p>;
  }

  return (
    <>
      <div className="space-y-3">
        {optimisticList.map((user) => (
          <UserCard
            key={user.id}
            username={user.username}
            displayName={user.displayName}
            avatarUrl={user.avatarUrl}
            locale={locale}
            actions={
              <button
                type="button"
                onClick={() => handleUnfollow(user)}
                disabled={isPending}
                className="rounded-full border border-border px-5 py-1.5 text-sm font-semibold text-foreground transition-colors hover:border-destructive/30 hover:text-destructive hover:bg-destructive/10 disabled:opacity-50 cursor-pointer"
              >
                {t('unfollow')}
              </button>
            }
          />
        ))}
      </div>

      <ConfirmationModal
        isOpen={confirmTarget !== null}
        title={t('unfollowConfirmTitle')}
        message={t('unfollowConfirmMessage', {
          name: resolveAuthorName(confirmTarget, { fallback: '' }),
        })}
        confirmText={t('unfollow')}
        cancelText={t('cancel')}
        confirmVariant="danger"
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    </>
  );
}
