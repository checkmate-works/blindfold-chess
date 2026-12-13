'use client';

import { useId, useState } from 'react';

import { Button } from '@/app/_components';
import { useSafeLocale } from '@/i18n/use-safe-locale';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { Modal } from '@/app/[locale]/_components/Modal';

import type { PositionDraftConflict } from '../../_hooks/use-position-draft-sync';

type Props = { conflict: PositionDraftConflict | null };

/**
 * Asks which version of a draft to keep after another device saved it.
 *
 * Escape, the backdrop and the close button do nothing: autosave is stopped
 * until the author picks one of the two, so a dialog that could be waved
 * away would leave the editor silently not saving.
 */
export function PositionDraftConflictDialog({ conflict }: Props) {
  const t = useTranslations('practice.positionDrafts');
  const locale = useSafeLocale();
  const titleId = useId();
  const messageId = useId();
  const [busy, setBusy] = useState(false);

  if (conflict === null) return null;

  const updatedAt = new Date(conflict.serverUpdatedAt);
  const date = Number.isNaN(updatedAt.getTime())
    ? conflict.serverUpdatedAt
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
        updatedAt
      );

  const keepMine = async () => {
    setBusy(true);
    try {
      await conflict.keepMine();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => {}}
      maxWidth="max-w-md"
      trapFocus
      aria-labelledby={titleId}
      aria-describedby={messageId}
    >
      <h2 id={titleId} className="mb-4 text-xl font-bold text-foreground">
        {t('conflictTitle')}
      </h2>
      <div id={messageId} className="mb-6 space-y-2 text-muted-foreground">
        <p>{t('conflictMessage')}</p>
        <p className="text-sm">{t('conflictServerUpdatedAt', { date })}</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          onClick={conflict.useServer}
          disabled={busy}
          className="min-h-11 sm:min-h-0"
        >
          {t('conflictUseServer')}
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={() => void keepMine()}
          disabled={busy}
          loading={busy}
          className="min-h-11 sm:min-h-0"
        >
          {t('conflictKeepMine')}
        </Button>
      </div>
    </Modal>
  );
}
