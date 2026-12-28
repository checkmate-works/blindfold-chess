'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type {
  PositionDraftKind,
  PositionDraftUnreadableReason,
} from '@blindfold-chess/features/position-draft';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

import { deletePositionDraft } from '../../_actions/deletePositionDraft';
import { markDraftsChanged } from '../../_lib/changed-drafts';

type Props = {
  id: string;
  kind: PositionDraftKind;
  reason: PositionDraftUnreadableReason;
  /** Where to go once the draft is deleted, e.g. `/mypage/drafts`. */
  listHref: string;
};

/**
 * Shown instead of the editor when a draft cannot be opened by this build:
 * saved by a newer app version (updating opens it) or unreadable. The draft
 * is never deleted for the author — it may be the only copy of their work and
 * a newer build may still read it — so deleting it is offered as an explicit,
 * confirmed choice.
 */
export function UnreadableDraftNotice({ id, kind, reason, listHref }: Props) {
  const t = useTranslations('practice.positionDrafts');
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    setFailed(false);
    try {
      const result = await deletePositionDraft({ id });
      if ('success' in result || result.error === 'notFound') {
        markDraftsChanged(kind);
        setConfirming(false);
        router.push(listHref);
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="space-y-3 rounded-md border border-border bg-secondary px-4 py-3"
      data-draft-kind={kind}
    >
      <h2 className="font-semibold text-foreground">{t('unreadableTitle')}</h2>
      <p className="text-sm text-muted-foreground">
        {reason === 'newerVersion' ? t('unreadableNewerVersion') : t('unreadableInvalid')}
      </p>
      <Button type="button" variant="destructive" size="sm" onClick={() => setConfirming(true)}>
        {t('deleteDraft')}
      </Button>
      <ConfirmationModal
        isOpen={confirming}
        title={t('deleteConfirmTitle')}
        message={t('deleteConfirmMessage')}
        confirmText={t('deleteConfirm')}
        cancelText={t('deleteCancel')}
        confirmVariant="danger"
        isLoading={deleting}
        error={failed ? t('statusError') : null}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
