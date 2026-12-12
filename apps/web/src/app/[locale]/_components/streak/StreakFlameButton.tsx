'use client';

import { useState } from 'react';

import dynamic from 'next/dynamic';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { StreakIcon } from '@blindfold-chess/icons';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

const StreakAppModal = dynamic(() => import('./StreakAppModal'), { ssr: false });

/**
 * The streak flame, as a button that opens `StreakAppModal`: the invitation
 * to the native app, whose push notifications remind the member to practise
 * each day.
 *
 * Drawn at the size of the text it sits in; the padding, cancelled by a
 * negative margin, widens the tap area without moving the line around it.
 */
export function StreakFlameButton() {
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
        aria-label={t('appModal.open')}
        aria-haspopup="dialog"
        className={`-m-1.5 inline-flex shrink-0 cursor-pointer rounded-full p-1.5 transition-transform hover:scale-110 ${FOCUS_RING_CLASSES}`}
      >
        <StreakIcon
          size={14}
          aria-hidden="true"
          className="text-streak-flame fill-streak-flame-core"
        />
      </button>
      {hasOpened && <StreakAppModal isOpen={isOpen} onClose={() => setIsOpen(false)} />}
    </>
  );
}
