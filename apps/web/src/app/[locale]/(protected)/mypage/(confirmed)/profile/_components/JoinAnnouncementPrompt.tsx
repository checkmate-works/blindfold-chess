'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import { MemberJoinedCardPreview } from '@/app/[locale]/(public)/(home)/_components/MemberJoinedCard';
import { Modal } from '@/app/[locale]/_components/Modal';
import { useToast } from '@/app/[locale]/_contexts/ToastContext';

import {
  JoinAnnouncementButtons,
  JoinAnnouncementNotes,
  useJoinAnnouncementDecision,
} from '../../onboarding/_components/JoinAnnouncementChoice';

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
  const { pending, isBusy, error, decide } = useJoinAnnouncementDecision((announced) => {
    showToast(announced ? t('postedMessage') : t('declinedMessage'), 'success');
    onAnswered(announced);
  });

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

        <JoinAnnouncementNotes error={error} />

        <JoinAnnouncementButtons pending={pending} isBusy={isBusy} decide={decide} />
      </div>
    </Modal>
  );
}
