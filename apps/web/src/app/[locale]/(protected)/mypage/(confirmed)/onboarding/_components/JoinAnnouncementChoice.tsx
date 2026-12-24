'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { MEMBER_JOINED_RETENTION_DAYS } from '@/lib/feed-items/member-joined';

import { decideJoinAnnouncement } from '../_actions/decideJoinAnnouncement';

/**
 * Sending the answer to the arrival-announcement question, for the wizard's
 * step and the profile page's dialog. `onDecided` gets what is on record, not
 * the button that was pressed: a second tab or an earlier visit may have
 * answered first, and the other way.
 */
export function useJoinAnnouncementDecision(onDecided: (announced: boolean) => void) {
  const t = useTranslations('onboardingWizard.joinAnnouncement');
  /** The answer being sent, or null when none is. */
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
    onDecided(result.outcome === 'announced');
  };

  return { pending, isBusy: pending !== null, error, decide };
}

/** How long the card stays and how to delete it, then why the last answer failed. */
export function JoinAnnouncementNotes({ error }: { error: string | null }) {
  const t = useTranslations('onboardingWizard.joinAnnouncement');
  return (
    <>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{t('retentionNote', { days: MEMBER_JOINED_RETENTION_DAYS })}</li>
        <li>{t('deleteNote')}</li>
      </ul>

      {error && <p className="text-sm text-destructive">{error}</p>}
    </>
  );
}

/** The two answers. Neither is a default. */
export function JoinAnnouncementButtons({
  pending,
  isBusy,
  decide,
}: Pick<ReturnType<typeof useJoinAnnouncementDecision>, 'pending' | 'isBusy' | 'decide'>) {
  const t = useTranslations('onboardingWizard.joinAnnouncement');
  return (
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
  );
}
