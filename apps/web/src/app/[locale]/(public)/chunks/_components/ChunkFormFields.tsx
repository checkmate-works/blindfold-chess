'use client';

import {
  FieldError,
  GenerateSlugButton,
  fieldBorderClass,
  fieldErrorProps,
} from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { BoardAnnotations } from '@/lib/board-annotations/types';
import {
  CHUNK_FEEDBACK_TOPICS,
  type ChunkFeedbackTopic,
  type ChunkStatus,
} from '@/lib/chunks/validation';
import type { FormMode } from '@/lib/form-mode';

import { BoardFenEditor } from '@/app/[locale]/(public)/practice/(free-play)/_components/BoardFenEditor';
import { EditableBoardSkeleton } from '@/app/[locale]/(public)/practice/(free-play)/_components/EditableBoardSkeleton';
import { SideToMoveToggle } from '@/app/[locale]/(public)/practice/(free-play)/_components/SideToMoveToggle';
import { useEditableBoardLabels } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-editable-board-labels';
import type { useFenBoardEditor } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-fen-board-editor';

import type { ChunkFormField } from '../_lib/chunk-form-validation';

type Props = {
  board: ReturnType<typeof useFenBoardEditor>;
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  slug: string;
  onSlugChange: (value: string) => void;
  annotations: BoardAnnotations;
  onAnnotationsChange: (next: BoardAnnotations) => void;
  /**
   * Intended status on the next submit, driven by the "Save as draft"
   * toggle (shown in both modes). Checked → draft; unchecked → the
   * preview's confirm becomes Publish. Edit seeds 'draft' (the only
   * status that reaches this form), so its checkbox starts checked.
   */
  status: ChunkStatus;
  onStatusChange: (next: ChunkStatus) => void;
  /**
   * Fields the author has ticked to request targeted feedback on.
   * Only meaningful in draft state — the checkbox group is hidden
   * whenever the draft toggle is off (the rows wouldn't be persisted by
   * the server anyway, see `createChunkEntry` / `publishChunkEntry`).
   */
  feedbackTopics: readonly ChunkFeedbackTopic[];
  onFeedbackTopicsChange: (next: ChunkFeedbackTopic[]) => void;
  /**
   * `'create'` shows the slug input as required + editable with the
   * "Generate from title" helper; `'edit'` locks it (slug is permanent —
   * see `lib/chunks/validation.ts` for the rationale).
   */
  mode: FormMode;
  pending: boolean;
  /**
   * The submit gate's verdict per control (`useSubmitError.messageFor`).
   * Drives the highlight, the `aria-invalid` / `aria-describedby` pair,
   * and the message rendered directly under the control — the author
   * should never have to hunt elsewhere on the page for the reason.
   */
  messageFor: (field: ChunkFormField) => string | null;
};

/**
 * Shared body of `ChunkForm` — title, description, board / FEN editor,
 * and the slug field. The position is entered through the same
 * `BoardFenEditor` as a puzzle's, with the side-to-move toggle over its
 * tools, but no "Starting position": a chunk is a few pieces. Annotations are intentionally
 * not editable from the user-facing form (defaulting to the empty
 * shape) — chunk annotations remain admin-only for now.
 */
export function ChunkFormFields({
  board,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  slug,
  onSlugChange,
  annotations,
  onAnnotationsChange,
  status,
  onStatusChange,
  feedbackTopics,
  onFeedbackTopicsChange,
  mode,
  pending,
  messageFor,
}: Props) {
  const t = useTranslations('chunks.form');
  const editableBoardLabels = useEditableBoardLabels('chunks.form');

  const titleError = messageFor('title');
  const descriptionError = messageFor('description');
  const slugError = messageFor('slug');
  const fenError = messageFor('fen');

  // A description is only mandatory on the publish path, so the required
  // marker follows the "Save as draft" toggle rather than being static.
  // Create mode defaults to publishing — without this the requirement
  // was invisible until submit rejected it.
  const descriptionRequired = status === 'published';

  return (
    <>
      <div>
        <label htmlFor="chunk-title" className="block text-sm font-medium mb-1">
          {t('fields.title')} <span className="text-destructive">*</span>
        </label>
        <input
          id="chunk-title"
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          className={`w-full px-3 py-2 rounded border bg-card text-foreground ${fieldBorderClass(titleError)}`}
          required
          {...fieldErrorProps('chunk-title-error', titleError)}
        />
        <FieldError id="chunk-title-error" message={titleError} />
      </div>

      <div>
        <label htmlFor="chunk-description" className="block text-sm font-medium mb-1">
          {t('fields.description')}{' '}
          {descriptionRequired && <span className="text-destructive">*</span>}
        </label>
        <textarea
          id="chunk-description"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          rows={4}
          className={`w-full px-3 py-2 rounded border bg-card text-foreground ${fieldBorderClass(descriptionError)}`}
          required={descriptionRequired}
          {...fieldErrorProps('chunk-description-error', descriptionError)}
        />
        <FieldError id="chunk-description-error" message={descriptionError} />
      </div>

      <BoardFenEditor
        board={board}
        ids={{
          editor: 'chunk-position',
          positionError: 'chunk-position-error',
          fen: 'chunk-fen',
          fenError: 'chunk-fen-error',
        }}
        labels={{
          group: t('positionLabel'),
          tabBoard: t('tabBoard'),
          tabFen: t('tabFen'),
          flipBoard: t('flipBoard'),
          positionInvalid: t('errors.invalidFen'),
          fen: t('fields.fen'),
          fenInvalid: t('errors.invalidFen'),
          clearBoard: {
            clear: t('clearBoard'),
            confirmTitle: t('clearBoardConfirmTitle'),
            confirmMessage: t('clearBoardConfirmMessage'),
            confirm: t('clearBoardConfirm'),
            cancel: t('clearBoardCancel'),
          },
        }}
        fenError={fenError}
        boardLabels={editableBoardLabels}
        onFlip={board.handleFlip}
        boardSkeleton={<EditableBoardSkeleton />}
        heading={<span className="block text-sm font-medium mb-1">{t('positionLabel')}</span>}
        sideToMove={
          <SideToMoveToggle
            value={board.sideToMove}
            onChange={board.handleSideToMoveChange}
            labels={{ group: t('sideToMove'), white: t('sideWhite'), black: t('sideBlack') }}
          />
        }
        fenHint={t('hints.fen')}
        annotations={annotations}
        onAnnotationsChange={onAnnotationsChange}
      />

      <div>
        <label htmlFor="chunk-slug" className="block text-sm font-medium mb-1">
          {t('fields.slug')} {mode === 'create' && <span className="text-destructive">*</span>}
        </label>
        <div className="flex gap-2">
          <input
            id="chunk-slug"
            type="text"
            value={slug}
            onChange={(e) => onSlugChange(e.target.value)}
            placeholder="rook-battery"
            className={`flex-1 px-3 py-2 rounded border bg-card text-foreground font-mono text-sm disabled:opacity-60 disabled:cursor-not-allowed ${fieldBorderClass(slugError)}`}
            required={mode === 'create'}
            {...fieldErrorProps('chunk-slug-error', slugError)}
          />
          <GenerateSlugButton
            title={title}
            onSlugChange={onSlugChange}
            label={t('actions.generateFromTitle')}
            disabled={pending}
          />
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {mode === 'create' ? t('hints.slugCreate') : t('hints.slugDraftEditable')}
        </p>
        <FieldError id="chunk-slug-error" message={slugError} />
      </div>

      <div className="rounded border border-border bg-card p-3">
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={status === 'draft'}
            onChange={(e) => onStatusChange(e.target.checked ? 'draft' : 'published')}
            disabled={pending}
            className="mt-0.5"
          />
          <span className="space-y-1">
            <span className="block font-medium">{t('draft.toggleLabel')}</span>
            <span className="block text-xs text-muted-foreground">{t('draft.toggleHint')}</span>
          </span>
        </label>
      </div>

      {/*
       * Feedback-topic checkboxes are draft-only in both modes: they appear
       * only while "Save as draft" is on (the server-side mutation also
       * ignores topics when status !== 'draft'). Unchecking the toggle to
       * publish hides them, since a published chunk carries no draft-only
       * feedback signals.
       */}
      {status === 'draft' && (
        <fieldset className="space-y-2 rounded border border-border bg-card p-3">
          <legend className="px-1 text-sm font-medium">{t('feedbackTopics.legend')}</legend>
          <p className="text-xs text-muted-foreground">{t('feedbackTopics.hint')}</p>
          <div className="space-y-1">
            {CHUNK_FEEDBACK_TOPICS.map((topic) => {
              const checked = feedbackTopics.includes(topic);
              return (
                <label key={topic} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={pending}
                    onChange={(e) => {
                      // Toggle by replacing the array — small fixed size
                      // (currently 2 topics), so the O(n) splice is fine
                      // and avoids holding stale references in the parent.
                      const next = e.target.checked
                        ? [...feedbackTopics, topic]
                        : feedbackTopics.filter((t) => t !== topic);
                      onFeedbackTopicsChange(next as ChunkFeedbackTopic[]);
                    }}
                  />
                  <span>
                    {/* chunks.form.feedbackTopics.options.<ChunkFeedbackTopic>: chunks.form.feedbackTopics.options.title, chunks.form.feedbackTopics.options.description (CHUNK_FEEDBACK_TOPICS) */}
                    {t(`feedbackTopics.options.${topic}` as 'feedbackTopics.options.title')}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </>
  );
}
