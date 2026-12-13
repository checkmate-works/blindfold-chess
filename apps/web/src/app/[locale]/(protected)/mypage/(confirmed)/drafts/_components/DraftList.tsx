'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { Link, useRouter } from '@/i18n/routing';
import { validateFenFormat } from '@blindfold-chess/features/chess-core/fen';
import type {
  PositionDraftKind,
  PositionDraftSummary,
} from '@blindfold-chess/features/position-draft';
import { FiTrash2 } from 'react-icons/fi';

import { ThemedBoardThumbnail } from '@/lib/positions/ui/ThemedBoardThumbnail';

import { deletePositionDraft } from '@/app/[locale]/(public)/practice/(free-play)/_actions/deletePositionDraft';
import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

/**
 * A draft row as the list shows it: the server summary plus its update time
 * already written out as text. The page formats the time on the server, the
 * way the published-problem lists do, so the client does not re-render it
 * against its own clock and disagree with the server's HTML.
 */
export type DraftListItem = PositionDraftSummary & { updatedAtLabel: string };

/**
 * Every string the list shows, resolved by the page on the server. The list
 * takes them as props instead of calling a translator: its wording lives in
 * `MypageDrafts` and in `practice.positionDrafts`, and reading those on the
 * client would put both namespaces (the whole `practice` dictionary) in the
 * client dictionary of every mypage route.
 */
export type DraftListLabels = {
  empty: string;
  kind: Record<PositionDraftKind, string>;
  untitled: string;
  continue: string;
  unreadableBadge: string;
  unreadableReason: { newerVersion: string; invalid: string };
  deleteDraft: string;
  deleteConfirmTitle: string;
  deleteConfirmMessage: string;
  deleteConfirm: string;
  deleteCancel: string;
  /** Shown in the dialog when the delete was refused for too many attempts. */
  deleteRateLimited: string;
  /** Shown in the dialog when the delete failed for any other reason. */
  deleteFailed: string;
};

type Props = {
  drafts: DraftListItem[];
  labels: DraftListLabels;
  locale: string;
};

/** The creation page that reopens a draft of each kind. */
const CONTINUE_PATH: Record<PositionDraftKind, string> = {
  puzzle: '/practice/puzzle/new',
  memory: '/practice/position-memory/new',
};

/**
 * The member's saved position drafts, newest first, each with a way back
 * into its creation page and a confirmed delete. There is no pagination: a
 * member keeps at most `POSITION_DRAFTS_MAX_PER_USER` drafts.
 */
export function DraftList({ drafts, labels, locale }: Props) {
  const router = useRouter();
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (drafts.length === 0) {
    return <p className="text-muted-foreground text-center py-8">{labels.empty}</p>;
  }

  const closeDialog = () => {
    setPendingDelete(null);
    setDeleteError(null);
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deletePositionDraft({ id: pendingDelete });
      // `notFound` means another device already published or discarded it:
      // the row is gone either way, so the list just catches up.
      if ('success' in result || result.error === 'notFound') {
        closeDialog();
        router.refresh();
        return;
      }
      setDeleteError(
        result.error === 'rateLimited' ? labels.deleteRateLimited : labels.deleteFailed
      );
    } catch {
      setDeleteError(labels.deleteFailed);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <ul className="space-y-3">
        {drafts.map((draft) => (
          <DraftRow
            key={draft.id}
            draft={draft}
            labels={labels}
            locale={locale}
            onDelete={() => {
              setDeleteError(null);
              setPendingDelete(draft.id);
            }}
          />
        ))}
      </ul>
      <ConfirmationModal
        isOpen={pendingDelete !== null}
        title={labels.deleteConfirmTitle}
        message={labels.deleteConfirmMessage}
        confirmText={labels.deleteConfirm}
        cancelText={labels.deleteCancel}
        confirmVariant="danger"
        isLoading={deleting}
        error={deleteError}
        onConfirm={() => void handleDelete()}
        onCancel={closeDialog}
      />
    </>
  );
}

function DraftRow({
  draft,
  labels,
  locale,
  onDelete,
}: {
  draft: DraftListItem;
  labels: DraftListLabels;
  locale: string;
  onDelete: () => void;
}) {
  // The preview is drawn only from a board the thumbnail can parse: a draft
  // is saved mid-edit, so its FEN may be empty or half-typed.
  const previewFen = draft.fen && validateFenFormat(draft.fen) ? draft.fen : null;

  return (
    <li
      className="relative flex gap-3 rounded-md border border-border p-3"
      data-testid="draft-row"
      data-draft-id={draft.id}
    >
      <div className="h-16 w-16 shrink-0">
        {previewFen && <ThemedBoardThumbnail fen={previewFen} className="h-full w-full" />}
      </div>
      {/* `pr-10` keeps the text clear of the delete button in the corner. */}
      <div className="min-w-0 flex-1 space-y-1 pr-10">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{labels.kind[draft.kind]}</span>
          <time dateTime={draft.updatedAt}>{draft.updatedAtLabel}</time>
        </div>
        <p className="truncate font-medium text-foreground">{draft.title ?? labels.untitled}</p>
        {/*
          A draft this build cannot read (saved by a newer app version, or not
          in a shape it understands) stays listed as one that cannot be opened,
          never dropped or deleted on its own: it is the member's work, maybe
          the only copy, and an older app can still be installed somewhere
          after the format moves on. So the row offers no way into the editor,
          only the explicit, confirmed delete.
        */}
        {draft.readable ? (
          <div className="pt-1">
            <Link
              href={`${CONTINUE_PATH[draft.kind]}?draft=${encodeURIComponent(draft.id)}`}
              locale={locale}
              className="inline-block"
            >
              <Button asChild variant="primary" size="sm" className="min-h-11 sm:min-h-0">
                {labels.continue}
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-1">
            <span className="inline-block rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">
              {labels.unreadableBadge}
            </span>
            <p className="text-sm text-muted-foreground">
              {draft.unreadableReason === 'newerVersion'
                ? labels.unreadableReason.newerVersion
                : labels.unreadableReason.invalid}
            </p>
          </div>
        )}
      </div>
      {/*
        Delete sits apart from "Continue", in the top corner, as a quiet icon:
        side by side in one row the two were a slip of the thumb apart on a
        phone, and the destructive one was the larger. The button is a 44px
        square, the touch target both platform guidelines ask for, and the
        confirmation dialog still stands between a tap and the deletion.
      */}
      <button
        type="button"
        onClick={onDelete}
        aria-label={labels.deleteDraft}
        title={labels.deleteDraft}
        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
      >
        <FiTrash2 className="h-4 w-4" aria-hidden />
      </button>
    </li>
  );
}
