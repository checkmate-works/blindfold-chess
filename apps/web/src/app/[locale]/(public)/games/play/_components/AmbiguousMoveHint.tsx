'use client';

import { useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FaRegLightbulb } from 'react-icons/fa';

import { Modal } from '@/app/[locale]/_components/Modal';

type Props = {
  /** The move as typed, e.g. `Nd2`. */
  move: string;
  /** The legal moves it could have meant (`findDisambiguations`). */
  candidates: readonly string[];
  /** Called once the explanation is closed: the hint has been read. */
  onRead: () => void;
};

/**
 * A light-bulb row under the move input that opens why a move such as `Nd2`
 * was refused although a knight can go there: two knights can, so the move
 * has to name which one (`Nbd2`, `Nfd2`). The explanation lists the moves the
 * player could have meant in this position.
 *
 * Shown by the AI game only once the player has been refused this way more
 * than once (see `useAmbiguousMoveHint`), so a slip is just the "Invalid
 * move" and the explanation comes when it is evidently needed.
 */
export function AmbiguousMoveHint({ move, candidates, onRead }: Props) {
  const t = useTranslations('play.ambiguousHint');
  const [open, setOpen] = useState(false);

  const close = () => {
    setOpen(false);
    onRead();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-live="polite"
        className="mt-2 flex w-full items-center gap-2 rounded-md bg-primary/10 px-3 py-2 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/15 touch-manipulation"
      >
        <FaRegLightbulb className="h-4 w-4 shrink-0" aria-hidden />
        <span>{t('prompt')}</span>
      </button>
      <Modal isOpen={open} onClose={close} title={t('title')} maxWidth="max-w-md" sheetOnMobile>
        <div className="space-y-3 text-sm text-foreground">
          <p>{t('body')}</p>
          <p>{t('candidates', { move, candidates: candidates.join(' / ') })}</p>
        </div>
      </Modal>
    </>
  );
}
