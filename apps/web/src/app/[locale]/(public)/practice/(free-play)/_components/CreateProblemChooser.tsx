'use client';

import { type ReactNode, useState } from 'react';

import { Button } from '@/app/_components/Button';
import { FaPlus } from 'react-icons/fa';

import { Modal } from '@/app/[locale]/_components/Modal';

/**
 * The create button of a problem list for a member with drafts: instead of
 * leading to the empty form it opens the choices (`children`, rendered on the
 * server), a bottom sheet on a phone-width screen as in the app and a
 * centered dialog on a wider one.
 */
export function CreateProblemChooser({
  label,
  children,
}: {
  /** The button's text, which also names the sheet. */
  label: string;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="primary"
        size="lg"
        icon={<FaPlus />}
        fullWidth
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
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
