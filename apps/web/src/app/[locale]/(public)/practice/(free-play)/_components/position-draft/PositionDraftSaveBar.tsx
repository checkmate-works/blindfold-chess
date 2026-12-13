'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { POSITION_DRAFTS_MAX_PER_USER } from '@blindfold-chess/features/position-draft';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';

/**
 * Error codes with a sentence of their own under `practice.positionDrafts.errors`;
 * any other code falls back to the generic "could not save" line.
 */
const SPECIFIC_ERRORS = new Set([
  'notFound',
  'draftTagsChanged',
  'draftUnreadable',
  'draftNewerVersion',
  'profileRequired',
  'rateLimited',
]);

type Props = {
  sync: PositionDraftSync;
  /** Whether the content is complete enough to save (the button is hidden otherwise). */
  canSave: boolean;
  /** The drafts list, e.g. `/mypage/drafts`. */
  listHref: string;
};

/**
 * The draft controls of a creation step: where the draft stands, "Save
 * draft", "Delete draft" once there is one, and a way to the drafts list.
 *
 * The status line is `aria-live="polite"`: autosave changes it without the
 * author doing anything, which a screen-reader user should hear about
 * without being interrupted. Reaching the per-user cap is shown with the
 * list link next to it, because deleting an old draft there is the only way
 * forward.
 */
export function PositionDraftSaveBar({ sync, canSave, listHref }: Props) {
  const t = useTranslations('practice.positionDrafts');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const statusText = (() => {
    switch (sync.status) {
      case 'saving':
        return t('statusSaving');
      case 'saved':
        return t('statusSaved');
      case 'pendingLocal':
        return t('statusPendingLocal');
      case 'error':
        if (sync.errorCode === 'draftLimitReached') {
          return t('limitReached', { limit: POSITION_DRAFTS_MAX_PER_USER });
        }
        if (sync.errorCode !== null && SPECIFIC_ERRORS.has(sync.errorCode)) {
          return t(`errors.${sync.errorCode}`);
        }
        return t('statusError');
      default:
        return '';
    }
  })();
  const isError = sync.status === 'error';

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await sync.remove();
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {canSave && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void sync.save()}
          disabled={sync.status === 'saving' || sync.conflict !== null}
        >
          {t('saveDraft')}
        </Button>
      )}
      <p aria-live="polite" className={isError ? 'text-destructive' : 'text-muted-foreground'}>
        {statusText}
        {isError && sync.errorCode === 'draftLimitReached' && (
          <>
            {' '}
            <Link href={listHref} className="underline hover:text-foreground">
              {t('listLink')}
            </Link>
          </>
        )}
      </p>
      <div className="ml-auto flex items-center gap-3">
        {sync.link !== null && (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className="text-destructive hover:text-destructive/80"
          >
            {t('deleteDraft')}
          </button>
        )}
        <Link href={listHref} className="text-muted-foreground underline hover:text-foreground">
          {t('listLink')}
        </Link>
      </div>
      <ConfirmationModal
        isOpen={confirmingDelete}
        title={t('deleteConfirmTitle')}
        message={t('deleteConfirmMessage')}
        confirmText={t('deleteConfirm')}
        cancelText={t('deleteCancel')}
        confirmVariant="danger"
        isLoading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </div>
  );
}
