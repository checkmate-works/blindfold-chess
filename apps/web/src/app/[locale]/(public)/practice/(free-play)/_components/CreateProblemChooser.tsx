'use client';

import { type ReactNode, useState } from 'react';

import { Modal } from '@/app/[locale]/_components/Modal';

import {
  CREATE_PROBLEM_TRIGGER_CLASSES,
  CreateProblemTriggerContent,
} from './create-problem-trigger';

/**
 * The create button of a problem list for a member with drafts: instead of
 * leading to the empty form it opens the choices (`children`, rendered on the
 * server), a bottom sheet on a phone-width screen as in the app and a
 * centered dialog on a wider one.
 */
export function CreateProblemChooser({
  label,
  text,
  tourId,
  children,
}: {
  /** Names the button and the sheet. */
  label: string;
  /** The word on the button where there is room for one. */
  text: string;
  tourId: string;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        data-tour-id={tourId}
        className={CREATE_PROBLEM_TRIGGER_CLASSES}
        onClick={() => setIsOpen(true)}
      >
        <CreateProblemTriggerContent text={text} />
      </button>
      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={label}
        maxWidth="max-w-md"
        trapFocus
        sheetOnMobile
      >
        {children}
      </Modal>
    </>
  );
}
