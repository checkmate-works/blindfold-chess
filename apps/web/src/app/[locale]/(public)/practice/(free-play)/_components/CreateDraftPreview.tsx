'use client';

import { type ReactNode, useState } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  type PositionDraftKind,
  clearPendingPositionDraft,
} from '@blindfold-chess/features/position-draft';

import type { ChunkOption } from '@/lib/chunks/types';
import { localizeActionError } from '@/lib/i18n/localize-action-error';
import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';
import type { CreatePositionEntryResult } from '@/lib/positions/user-position-mutations';
import type { ThemeOption } from '@/lib/themes/types';

import { stashGrantedRanks } from '@/app/[locale]/(public)/practice/_lib/granted-ranks-stash';

import { useDraftPreview } from '../_hooks/use-draft-preview';
import { useResolvedDraftTags } from '../_hooks/use-resolved-draft-tags';
import { markDraftsChanged } from '../_lib/changed-drafts';
import type { DraftConflictResult } from '../_lib/draft-conflict-result';
import { DraftPreviewLayout, DraftPreviewSkeleton } from './DraftPreviewLayout';
import { PositionDraftNotices } from './position-draft';

/**
 * Rejections this screen has copy for. Everything else falls through as the
 * raw code on purpose — an unrecognised failure stays visible to the author
 * and to whoever reads the bug report, rather than being flattened into a
 * sentence that says nothing.
 */
const CREATE_ERROR_CODES = new Set(['profileRequired']);

/**
 * Rejections of publishing a server draft, worded under
 * `practice.positionDrafts.errors` because they are about the draft rather
 * than the kind being created.
 */
const DRAFT_PUBLISH_ERROR_CODES = new Set(['notFound', 'draftTagsChanged', 'draftUnreadable']);

/** What publishing a server draft answers: the create result, or a newer save. */
export type PublishDraftResult = CreatePositionEntryResult | DraftConflictResult;

/** The fields of a creation draft this frame reads itself. */
type CreatableDraft = {
  fen: string;
  title: string;
  description: string;
  themeIds?: string[];
  chunkIds?: string[];
  forkedFromId?: string;
  /** The server draft the slot belongs to, when the author saved one. */
  draftId?: string;
  draftRevision?: number;
};

/** The create-action payload every position kind shares, built from the draft. */
export type CreateDraftFields = {
  fen: string;
  title: string;
  description: string | null;
  themeIds: string[] | undefined;
  chunkIds: string[] | undefined;
  forkedFromId: string | null;
};

type Props<TDraft extends CreatableDraft> = {
  /** `next-intl` namespace holding `createError`, `createCta`, `backToEditCta`
   * and `errors.*`. */
  namespace: string;
  readDraft: () => TDraft | null;
  clearDraft: () => void;
  /** Where a direct URL hit with no draft is bounced to: the flow's first step. */
  fallbackPath: string;
  /** Where "Back to edit" goes: the step immediately before this one. The draft
   * stays in sessionStorage so that step silently rehydrates its form. After a
   * publish refused because the server's draft has moved on, it goes to
   * `fallbackPath` instead. */
  backPath: string;
  /** Path under which the created row's detail page lives, e.g. `/practice/puzzle`. */
  detailBasePath: string;
  stepIndicator: ReactNode;
  /** Tag catalog used to resolve the draft's persisted theme/chunk IDs into
   * display labels for the read-only preview tag list. */
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  /** Run the kind's create action; `fields` is the payload every kind sends,
   * `draft` is there for what only this kind adds (a puzzle's solution). */
  create: (draft: TDraft, fields: CreateDraftFields) => Promise<CreatePositionEntryResult>;
  /** The draft body: a static board for position-memory, a replay for puzzles. */
  children: (draft: TDraft) => ReactNode;
} & (
  | {
      /**
       * Publish the server draft the slot is attached to, from the content
       * the server holds at `revision`. Used instead of `create` whenever the
       * slot names a draft, so publishing also deletes the draft and a save
       * made elsewhere since is caught as a conflict rather than overwritten.
       */
      publish: (link: { draftId: string; revision: number }) => Promise<PublishDraftResult>;
      /** The draft kind, for forgetting the device's unsaved copy once published. */
      draftKind: PositionDraftKind;
    }
  | { publish?: undefined; draftKind?: undefined }
);

/**
 * The last step of a create flow: show the stored draft read-only, then
 * publish it. Position-memory and puzzle creation share everything here but
 * the draft type, where the flow starts and steps back to, the action that
 * creates the row, and the board body — those come in as props and a slot.
 *
 * On success, any belt-rank grants triggered by the submission are stashed
 * for the `RankAchievementModal` on the destination page, the draft is
 * cleared, and the author lands straight on the created row so they can
 * verify it.
 */
export function CreateDraftPreview<TDraft extends CreatableDraft>({
  namespace,
  readDraft,
  clearDraft,
  fallbackPath,
  backPath,
  detailBasePath,
  stepIndicator,
  availableThemes,
  availableChunks,
  create,
  children,
  publish,
  draftKind,
}: Props<TDraft>) {
  const t = useTranslations(namespace);
  const tDrafts = useTranslations('practice.positionDrafts');

  const {
    draft,
    draftParam,
    hydrated,
    pending,
    error,
    isBlocking,
    confirm,
    cancel,
    submit,
    leave,
  } = useDraftPreview<TDraft>({
    readDraft,
    fallbackPath,
    submitErrorMessage: t('createError'),
    // Only a flow that can publish drafts checks the slot against `?draft=`.
    slotDraftId: publish ? (d) => d.draftId : undefined,
  });

  // A publish refused because the slot no longer matches the server's draft
  // succeeds only once the draft has been read again, which only the first
  // step does. The step before this one would hand the same slot back.
  const [slotOutdated, setSlotOutdated] = useState(false);

  const { selectedThemes, selectedChunks } = useResolvedDraftTags(
    draft,
    availableThemes,
    availableChunks
  );

  if (!hydrated || !draft) {
    return <DraftPreviewSkeleton stepIndicator={stepIndicator} />;
  }

  // Tags deleted since the slot was written are not shown (the catalog no
  // longer has them) and are not sent either: the create action refuses an
  // unknown tag id, so sending the slot's ids as they are would fail the
  // whole publish over a tag the author cannot even see. The author is told
  // what was left out.
  const droppedThemeIds = (draft.themeIds ?? []).filter(
    (id) => !selectedThemes.some((theme) => theme.id === id)
  );
  const droppedChunkIds = (draft.chunkIds ?? []).filter(
    (id) => !selectedChunks.some((chunk) => chunk.id === id)
  );

  const attached =
    publish && draft.draftId !== undefined && draft.draftRevision !== undefined
      ? { draftId: draft.draftId, revision: draft.draftRevision }
      : null;

  const localizeError = (result: { error: string }): string => {
    if (result.error === 'draftConflict') {
      // The preview holds no editable content to resolve a conflict with;
      // the author goes back to the first step, which reopens the draft
      // and offers the choice between the two versions.
      return tDrafts('conflictTitle');
    }
    if (DRAFT_PUBLISH_ERROR_CODES.has(result.error)) {
      return localizeActionError(result.error, tDrafts, DRAFT_PUBLISH_ERROR_CODES);
    }
    return localizeActionError(result.error, t, CREATE_ERROR_CODES);
  };

  const handleCreate = () =>
    submit(async () => {
      const result: PublishDraftResult =
        attached && publish
          ? await publish(attached)
          : await create(draft, {
              fen: draft.fen,
              title: draft.title,
              description: draft.description || null,
              themeIds:
                draft.themeIds === undefined ? undefined : selectedThemes.map((theme) => theme.id),
              chunkIds:
                draft.chunkIds === undefined ? undefined : selectedChunks.map((chunk) => chunk.id),
              forkedFromId: draft.forkedFromId ?? null,
            });
      if ('error' in result) {
        setSlotOutdated(result.error === 'draftConflict' || result.error === 'draftTagsChanged');
        return { error: localizeError(result) };
      }

      stashGrantedRanks(result.grantedRanks);
      clearDraft();
      if (attached && draftKind) {
        markDraftsChanged(draftKind);
        // The published draft is gone; a copy of it kept on this device
        // after a failed save would otherwise be offered back forever.
        await clearPendingPositionDraft(localStorageAdapter, draftKind, attached.draftId).catch(
          () => {}
        );
      }

      return { path: `${detailBasePath}/${result.id}?toast=position_created` };
    });

  return (
    <DraftPreviewLayout
      stepIndicator={stepIndicator}
      title={draft.title}
      description={draft.description}
      themes={selectedThemes}
      chunks={selectedChunks}
      error={error}
      pending={pending}
      submitLabel={t('createCta')}
      onSubmit={handleCreate}
      backLabel={t('backToEditCta')}
      // Back to the same draft: the first step reopens it from `?draft=`.
      onBack={() => {
        const path = slotOutdated ? fallbackPath : backPath;
        leave(draftParam === null ? path : `${path}?draft=${encodeURIComponent(draftParam)}`);
      }}
      guard={{ isBlocking, confirm, cancel }}
    >
      <PositionDraftNotices references={{ droppedThemeIds, droppedChunkIds, forkSource: 'none' }} />
      {children(draft)}
    </DraftPreviewLayout>
  );
}
