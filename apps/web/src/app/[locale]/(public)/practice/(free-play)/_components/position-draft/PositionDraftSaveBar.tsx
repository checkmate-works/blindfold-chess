'use client';

import { useState } from 'react';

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
  /** The drafts list, e.g. `/mypage/drafts`. */
  listHref: string;
  /**
   * Whether "Delete draft" is offered here once there is a draft: on the last
   * step, and on a step the author cannot get past.
   */
  canDelete: boolean;
};

/**
 * The draft bar of a creation step: where the draft stands and, on the last
 * step, "Delete draft". There is no save button, as in the app: the work is
 * saved by itself (`usePositionDraftSync`).
 *
 * The app offers the same on the same steps. The drafts list is not linked
 * from here, because it leads away from the work being edited, and the create
 * button of the problem list and My Page both lead to it.
 *
 * The status line is the only sign of a save, so it also says when everything
 * is saved, and stops saying so while a newer change waits to be sent. It
 * changes without the author doing anything, so it is `aria-live="polite"`,
 * and its line keeps its height while empty, so that a text coming and going
 * moves nothing. Nothing is said before the first change, when there is
 * no draft. Reaching the per-user cap is the one message with a link to the
 * list, because deleting an old draft there is the only way forward.
 */
export function PositionDraftSaveBar({ sync, listHref, canDelete }: Props) {
  const t = useTranslations('practice.positionDrafts');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const statusText = (() => {
    switch (sync.status) {
      case 'saving':
        return t('statusSaving');
      case 'saved':
        return sync.isDirty ? '' : t('statusSaved');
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
      <p
        aria-live="polite"
        className={`min-h-5 ${isError ? 'text-destructive' : 'text-muted-foreground'}`}
      >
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
      {canDelete && sync.link !== null && (
        <button
          type="button"
          onClick={() => setConfirmingDelete(true)}
          className="ml-auto text-destructive hover:text-destructive/80"
        >
          {t('deleteDraft')}
        </button>
      )}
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
