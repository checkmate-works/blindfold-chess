'use client';

import { type ReactNode, useState } from 'react';

import dynamic from 'next/dynamic';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { StreakIcon } from '@blindfold-chess/icons';

import { FOCUS_RING_CLASSES, TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';

const StreakAppModal = dynamic(() => import('./StreakAppModal'), { ssr: false });

/**
 * The streak — the flame and its words ("3-day streak") — as one button that
 * opens `StreakAppModal`: the invitation to the native app, whose push
 * notifications remind the member to practise each day.
 *
 * The words carry the muted text-link underline, because nothing else around
 * them says they can be tapped; the flame is inside the same button, so a tap
 * on either opens the modal. The button's name starts with the visible words
 * (what a voice-control user says to press it), followed by a screen-reader
 * note on where it leads.
 */
export function StreakButton({ children }: { children: ReactNode }) {
  const t = useTranslations('Streak');
  const [isOpen, setIsOpen] = useState(false);
  // Mount the modal from the first tap on, so its chunk loads only then.
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHasOpened(true);
          setIsOpen(true);
        }}
        aria-haspopup="dialog"
        className={`group inline-flex cursor-pointer items-center gap-1 rounded-sm text-muted-foreground ${FOCUS_RING_CLASSES}`}
      >
        <StreakIcon
          size={14}
          aria-hidden="true"
          className="shrink-0 text-streak-flame fill-streak-flame-core transition-transform group-hover:scale-110"
        />
        <span className={TEXT_LINK_MUTED_CLASSES}>{children}</span>
        <span className="sr-only">{t('appModal.open')}</span>
      </button>
      {hasOpened && <StreakAppModal isOpen={isOpen} onClose={() => setIsOpen(false)} />}
    </>
  );
}
