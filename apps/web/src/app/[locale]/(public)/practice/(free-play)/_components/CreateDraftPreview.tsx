'use client';

import type { ReactNode } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ChunkOption } from '@/lib/chunks/types';
import { localizeActionError } from '@/lib/i18n/localize-action-error';
import type { CreatePositionEntryResult } from '@/lib/positions/user-position-mutations';
import type { ThemeOption } from '@/lib/themes/types';

import { stashGrantedRanks } from '@/app/[locale]/(public)/practice/_lib/granted-ranks-stash';

import { useDraftPreview } from '../_hooks/use-draft-preview';
import { useResolvedDraftTags } from '../_hooks/use-resolved-draft-tags';
import { DraftPreviewLayout, DraftPreviewSkeleton } from './DraftPreviewLayout';

/**
 * Rejections this screen has copy for. Everything else falls through as the
 * raw code on purpose — an unrecognised failure stays visible to the author
 * and to whoever reads the bug report, rather than being flattened into a
 * sentence that says nothing.
 */
const CREATE_ERROR_CODES = new Set(['profileRequired']);

/** The fields of a creation draft this frame reads itself. */
type CreatableDraft = {
  fen: string;
  title: string;
  description: string;
  themeIds?: string[];
  chunkIds?: string[];
  forkedFromId?: string;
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
   * stays in sessionStorage so that step silently rehydrates its form. */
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
};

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
}: Props<TDraft>) {
  const t = useTranslations(namespace);

  const { draft, hydrated, pending, error, isBlocking, confirm, cancel, submit, leave } =
    useDraftPreview<TDraft>({
      readDraft,
      fallbackPath,
      submitErrorMessage: t('createError'),
    });

  const { selectedThemes, selectedChunks } = useResolvedDraftTags(
    draft,
    availableThemes,
    availableChunks
  );

  if (!hydrated || !draft) {
    return <DraftPreviewSkeleton stepIndicator={stepIndicator} />;
  }

  const handleCreate = () =>
    submit(async () => {
      const result = await create(draft, {
        fen: draft.fen,
        title: draft.title,
        description: draft.description || null,
        themeIds: draft.themeIds,
        chunkIds: draft.chunkIds,
        forkedFromId: draft.forkedFromId ?? null,
      });
      if ('error' in result) {
        return { error: localizeActionError(result.error, t, CREATE_ERROR_CODES) };
      }

      stashGrantedRanks(result.grantedRanks);
      clearDraft();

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
      onBack={() => leave(backPath)}
      guard={{ isBlocking, confirm, cancel }}
    >
      {children(draft)}
    </DraftPreviewLayout>
  );
}
