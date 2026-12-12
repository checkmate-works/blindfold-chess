'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { MEMBER_JOINED_RETENTION_DAYS } from '@/lib/feed-items/member-joined';
import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import { MemberJoinedCardPreview } from '@/app/[locale]/(public)/(home)/_components/MemberJoinedCard';
import { Modal } from '@/app/[locale]/_components/Modal';
import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import { decideJoinAnnouncement } from '../../onboarding/_actions/decideJoinAnnouncement';

type Props = {
  isOpen: boolean;
  /** Closed without answering: the question stays open for a later save. */
  onClose: () => void;
  /**
   * Answered: the page stops asking. `announced` is what is on record, which
   * may differ from the button pressed when another tab answered first.
   */
  onAnswered: (announced: boolean) => void;
  locale: string;
  /** The card's subject, as just saved. */
  member: SocialAuthorProfile;
};

/**
 * The onboarding's arrival-announcement question, asked again on the profile
 * page: a dialog with the same card preview, notes and two buttons, shown
 * after a member who left it unanswered saves a change to their profile within
 * a week of joining (`JOIN_ANNOUNCEMENT_REASK_DAYS`). It records the answer
 * through the onboarding's own action, so the one-shot claim, the posting and
 * the copy are the wizard step's, not a second implementation.
 *
 * Closing the dialog is not an answer: nothing is recorded, and the next save
 * within the window asks again. The page shows the dialog at most once per
 * visit (see `ProfileForm`), so a member making several edits in a row is not
 * interrupted on each.
 */
export function JoinAnnouncementPrompt({ isOpen, onClose, onAnswered, locale, member }: Props) {
  const t = useTranslations('onboardingWizard.joinAnnouncement');
  const tSquares = useTranslations('topics.squares');
  const { showToast } = useToast();
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (announce: boolean) => {
    setPending(announce);
    setError(null);
    const result = await decideJoinAnnouncement({ announce });
    setPending(null);
    if ('error' in result) {
      setError(t('error'));
      return;
    }
    // What is on record, not the button pressed: another tab may have
    // answered first.
    const announced = result.outcome === 'announced';
    showToast(announced ? t('postedMessage') : t('declinedMessage'), 'success');
    onAnswered(announced);
  };

  const isBusy = pending !== null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isBusy ? () => {} : onClose}
      title={t('title')}
      maxWidth="max-w-md"
      trapFocus
    >
      <div className="space-y-5">
        <MemberJoinedCardPreview
          member={member}
          locale={locale}
          justNowLabel={tSquares('justNow')}
        />

        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{t('retentionNote', { days: MEMBER_JOINED_RETENTION_DAYS })}</li>
          <li>{t('deleteNote')}</li>
        </ul>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="space-y-3">
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => decide(true)}
            loading={pending === true}
            disabled={isBusy}
          >
            {t('post')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            onClick={() => decide(false)}
            loading={pending === false}
            disabled={isBusy}
          >
            {t('decline')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
