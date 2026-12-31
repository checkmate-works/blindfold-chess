'use client';

import { type ReactNode, useState } from 'react';

import { LIST_CREATE_TRIGGER_CLASSES, ListCreateTriggerContent } from './ListCreateTrigger';
import { Modal } from './Modal';

/**
 * The create control of a list that has more than one way to add to it (a new
 * game's starts, a problem or one of its drafts): instead of leading to a form
 * it opens the choices (`children`, a `ListSection` rendered on the server), a
 * bottom sheet on a phone-width screen as in the app and a centered dialog on
 * a wider one. A list whose form opens at once has `ListCreateLink`.
 */
export function ListCreateChooser({
  label,
  text,
  tourId,
  children,
}: {
  /** Names the button and the dialog. */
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
        className={LIST_CREATE_TRIGGER_CLASSES}
        onClick={() => setIsOpen(true)}
      >
        <ListCreateTriggerContent text={text} />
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
