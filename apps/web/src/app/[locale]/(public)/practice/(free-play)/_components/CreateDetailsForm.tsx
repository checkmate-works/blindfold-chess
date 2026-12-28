'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { Button, FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  type PositionDraftKind,
  type PositionDraftPayload,
  clearPendingPositionDraft,
  positionDraftPayloadKey,
} from '@blindfold-chess/features/position-draft';
import { flushSync } from 'react-dom';

import type { ChunkOption } from '@/lib/chunks/types';
import { localizeActionError } from '@/lib/i18n/localize-action-error';
import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';
import type { CreatePositionEntryResult } from '@/lib/positions/user-position-mutations';
import type { ThemeOption } from '@/lib/themes/types';

import { stashGrantedRanks } from '@/app/[locale]/(public)/practice/_lib/granted-ranks-stash';

import { publishPositionDraft } from '../_actions/publishPositionDraft';
import {
  type LaterStepDraftLink,
  useLaterStepDraftLink,
  useLaterStepDraftSync,
} from '../_hooks/use-later-step-draft';
import { useTagPickerLabels } from '../_hooks/use-tag-picker-labels';
import { useTagSelection } from '../_hooks/use-tag-selection';
import { markDraftsChanged } from '../_lib/changed-drafts';
import { resolveOptionsByIds } from '../_lib/resolve-options';
import { TagPicker } from './TagPicker';
import { TitleDescriptionFields } from './TitleDescriptionFields';
import {
  ContinueBlockedNotice,
  PositionDraftConflictDialog,
  PositionDraftNotices,
  PositionDraftSaveBar,
} from './position-draft';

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

/** Where the member's saved drafts are listed. */
const DRAFTS_LIST_HREF = '/mypage/drafts';

/** The fields of a hand-off slot this step reads and edits itself. */
type CreatableSlot = {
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

/** The create-action payload every position kind shares. */
export type CreatePositionFields = {
  fen: string;
  title: string;
  description: string | null;
  themeIds: string[];
  chunkIds: string[];
  forkedFromId: string | null;
};

type Props<Slot extends CreatableSlot> = {
  kind: PositionDraftKind;
  /**
   * The kind's `next-intl` namespace, which holds `create.titleLabel`,
   * `create.descriptionLabel`, `create.titleRequired`,
   * `create.draftWriteFailed` and `details.*`.
   */
  namespace: string;
  /** The kind's hand-off slot. */
  readSlot: () => Slot | null;
  writeSlot: (slot: Slot) => boolean;
  clearSlot: () => void;
  slotToPayload: (slot: Slot) => PositionDraftPayload;
  /** The flow's first step, without locale or `?draft=`, like the paths below. */
  firstStepPath: string;
  /** The step immediately before this one. */
  previousStepPath: string;
  /** This step. */
  stepPath: string;
  /** Path under which the created row's detail page lives, e.g. `/practice/puzzle`. */
  detailBasePath: string;
  stepIndicator: ReactNode;
  /** The picker's catalog, which also resolves the tag ids the slot holds. */
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  /** Run the kind's create action; `fields` is the payload every kind sends,
   * `slot` is there for what only this kind adds (a puzzle's solution). */
  create: (slot: Slot, fields: CreatePositionFields) => Promise<CreatePositionEntryResult>;
  /** What is being published: a static board for position memory, a replay for puzzles. */
  children: (slot: Slot) => ReactNode;
};

/**
 * The last step of a create flow: the title, description and tags, under a
 * preview of the problem they belong to, and Publish. The mobile app ends
 * its flows on the same screen (`ComposeDetailsScreen`).
 *
 * Position-memory and puzzle creation share everything here but the slot
 * type, the routes around the step, the action that creates the row and the
 * preview; those come in as props and a slot.
 *
 * It reads the slot after mount and draws a placeholder until then, because
 * sessionStorage is empty during SSR. Without a slot of its own (a URL
 * opened directly, or one naming another draft) it sends the author to the
 * first step.
 */
export function CreateDetailsForm<Slot extends CreatableSlot>(props: Props<Slot>) {
  const { readSlot, firstStepPath, stepPath, stepIndicator } = props;
  const router = useRouter();
  const stepLink = useLaterStepDraftLink<Slot>({ readSlot, firstStepPath, stepPath });
  const stepLinkRef = useLatestRef(stepLink);

  const [slot, setSlot] = useState<Slot | null>(null);
  // Strictly once: a changed `router` identity must not read the slot again
  // under fields that are being edited.
  const didRead = useRef(false);
  useEffect(() => {
    if (didRead.current) return;
    didRead.current = true;
    const own = stepLinkRef.current.readOwnSlot();
    if (own === null) {
      router.replace(stepLinkRef.current.firstStepOfUrlDraft());
      return;
    }
    setSlot(own);
  }, [router, stepLinkRef]);

  if (slot === null) {
    return (
      <div className="space-y-6">
        {stepIndicator}
        <div className="h-32 animate-pulse rounded bg-muted/30" />
      </div>
    );
  }
  return <DetailsFields {...props} slot={slot} stepLink={stepLink} />;
}

/** Everything but what this step edits, for telling whether two copies differ elsewhere. */
function exceptDetailsKey(payload: PositionDraftPayload): string {
  return positionDraftPayloadKey({
    ...payload,
    title: '',
    description: '',
    themeIds: [],
    chunkIds: [],
  });
}

/** The step once its slot is read, so that the fields can start from it. */
function DetailsFields<Slot extends CreatableSlot>({
  kind,
  namespace,
  readSlot,
  writeSlot,
  clearSlot,
  slotToPayload,
  firstStepPath,
  previousStepPath,
  detailBasePath,
  stepIndicator,
  availableThemes,
  availableChunks,
  create,
  children,
  slot,
  stepLink,
}: Props<Slot> & { slot: Slot; stepLink: LaterStepDraftLink<Slot> }) {
  const router = useRouter();
  const t = useTranslations(`${namespace}.details`);
  // The field labels and messages are the ones the edit form uses.
  const tCreate = useTranslations(`${namespace}.create`);
  const tDrafts = useTranslations('practice.positionDrafts');
  const tagPickerLabels = useTagPickerLabels();

  const [title, setTitle] = useState(slot.title);
  const [description, setDescription] = useState(slot.description);
  const tags = useTagSelection({
    initialThemes: resolveOptionsByIds(slot.themeIds ?? [], availableThemes),
    initialChunks: resolveOptionsByIds(slot.chunkIds ?? [], availableChunks),
  });

  // Tags deleted since the slot was written are not in the catalog, so they
  // are neither shown nor sent: the server refuses an unknown tag id, and
  // would fail the whole publish over a tag the author cannot even see. The
  // author is told what was left out.
  const [dropped] = useState(() => ({
    droppedThemeIds: (slot.themeIds ?? []).filter(
      (id) => !availableThemes.some((theme) => theme.id === id)
    ),
    droppedChunkIds: (slot.chunkIds ?? []).filter(
      (id) => !availableChunks.some((chunk) => chunk.id === id)
    ),
  }));

  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // The last Publish stopped because the draft could not be saved.
  const [publishBlockedBySave, setPublishBlockedBySave] = useState(false);
  // A publish refused because this step's content no longer matches the
  // server's draft succeeds only once the draft has been read again, which
  // only the first step does. The step before this one would hand the same
  // slot back.
  const [slotOutdated, setSlotOutdated] = useState(false);
  const submitError = useSubmitError<'title'>((field) => field);

  const withEdits = (current: Slot): Slot => ({
    ...current,
    title,
    description,
    themeIds: tags.themeIds,
    chunkIds: tags.chunkIds,
  });

  const { sync, opened } = useLaterStepDraftSync<Slot>(stepLink, {
    kind,
    // The page turns a guest away, so whoever is here can have drafts.
    draftsEnabled: true,
    firstStepPath,
    slot,
    readSlot,
    writeSlot,
    slotToPayload,
    withEdits,
    adoptDeviceCopy: (device, fromSlot) => {
      if (exceptDetailsKey(device) !== exceptDetailsKey(fromSlot)) return false;
      setTitle(device.title);
      setDescription(device.description);
      tags.setSelectedThemes(resolveOptionsByIds(device.themeIds, availableThemes));
      tags.setSelectedChunks(resolveOptionsByIds(device.chunkIds, availableChunks));
      return true;
    },
    // The row still has the deleted tags, and the server refuses to publish
    // it like that (`draftTagsChanged`).
    saveOnOpen: dropped.droppedThemeIds.length + dropped.droppedChunkIds.length > 0,
  });

  // Attached to a draft, "unsaved" means "not yet on the server". Unattached,
  // the work of every step so far is only in this tab.
  const contentDirty = sync.link === null || sync.isDirty;
  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: !submitted && !stepLink.replacingUrl && contentDirty,
  });

  /**
   * Leave on purpose. `flushSync` relaxes the unsaved-changes guard before
   * our own push fires, so it does not prompt about it.
   */
  const leave = (path: string) => {
    flushSync(() => setSubmitted(true));
    router.push(path);
  };

  const localizeError = (code: string): string => {
    // Only the first step can settle this: it reopens the draft and offers
    // the choice between the two versions.
    if (code === 'draftConflict') return tDrafts('conflictTitle');
    if (DRAFT_PUBLISH_ERROR_CODES.has(code)) {
      return localizeActionError(code, tDrafts, DRAFT_PUBLISH_ERROR_CODES);
    }
    return localizeActionError(code, t, CREATE_ERROR_CODES);
  };

  /**
   * Publish what is on screen. A saved draft is published through the draft:
   * the server publishes the content it holds at the revision named and
   * deletes the draft, and a save made elsewhere since is caught as a
   * conflict rather than overwritten. So the edits of this step are saved
   * first, and a save that did not get through stops here; publishing anyway
   * would succeed with the older content. Work that is not a saved draft is
   * created from the slot and these fields.
   */
  async function publish(): Promise<boolean> {
    if (!(await sync.flush())) {
      setPublishBlockedBySave(true);
      return false;
    }
    const attached = stepLink.currentLink();
    const result = attached
      ? await publishPositionDraft({
          id: attached.draftId,
          kind,
          baseRevision: attached.revision,
        })
      : await create(slot, {
          fen: slot.fen,
          title,
          description: description || null,
          themeIds: tags.themeIds,
          chunkIds: tags.chunkIds,
          forkedFromId: slot.forkedFromId ?? null,
        });
    if ('error' in result) {
      setSlotOutdated(result.error === 'draftConflict' || result.error === 'draftTagsChanged');
      submitError.report(null, localizeError(result.error));
      return false;
    }

    // For the `RankAchievementModal` on the destination page.
    stashGrantedRanks(result.grantedRanks);
    clearSlot();
    if (attached) {
      markDraftsChanged(kind);
      // The published draft is gone; a copy of it kept on this device after
      // a failed save would otherwise be offered back forever.
      await clearPendingPositionDraft(localStorageAdapter, kind, attached.draftId).catch(() => {});
    }
    leave(`${detailBasePath}/${result.id}?toast=position_created`);
    return true;
  }

  async function handlePublish() {
    submitError.clear();
    setPublishBlockedBySave(false);
    if (title.trim() === '') {
      submitError.report('title', tCreate('titleRequired'));
      return;
    }
    setPending(true);
    let published = false;
    try {
      published = await publish();
    } catch {
      submitError.report(null, t('createError'));
    }
    // Once published the form stays locked until the next page is there: a
    // second press would create the same problem again.
    if (!published) setPending(false);
  }

  /**
   * Back goes on even when the save did not get through: the slot is written
   * with what is on screen, and the content is also kept on this device.
   * Holding the author here would only trap them while offline.
   */
  async function handleBack() {
    submitError.clear();
    setPending(true);
    if (stepLink.currentLink() !== null) await sync.flush();
    if (!writeSlot(stepLink.withLink(withEdits(slot)))) {
      setPending(false);
      submitError.report(null, tCreate('draftWriteFailed'));
      return;
    }
    leave(stepLink.withDraftParam(slotOutdated ? firstStepPath : previousStepPath));
  }

  return (
    <>
      <div className="space-y-6">
        {stepIndicator}

        <PositionDraftNotices references={{ ...dropped, forkSource: 'none' }} />

        {children(slot)}

        <TitleDescriptionFields
          t={tCreate}
          title={title}
          onTitleChange={setTitle}
          titleError={submitError.messageFor('title')}
          description={description}
          onDescriptionChange={setDescription}
          disabled={pending}
        />

        <TagPicker
          selectedThemes={tags.selectedThemes}
          selectedChunks={tags.selectedChunks}
          availableThemes={availableThemes}
          availableChunks={availableChunks}
          disabled={pending}
          onChange={tags.handleTagChange}
          labels={tagPickerLabels}
        />

        <PositionDraftSaveBar sync={sync} canSave={!pending} listHref={DRAFTS_LIST_HREF} />

        <FormErrorBanner ref={submitError.summaryRef} message={submitError.formMessage} />

        <div className="flex flex-col gap-3 pt-2">
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            disabled={pending || !opened}
            loading={pending}
            onClick={() => void handlePublish()}
          >
            {t('publishCta')}
          </Button>
          <ContinueBlockedNotice blocked={publishBlockedBySave} sync={sync} />
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            disabled={pending || !opened}
            onClick={() => void handleBack()}
          >
            {t('backCta')}
          </Button>
        </div>
      </div>

      <PositionDraftConflictDialog conflict={sync.conflict} />
      <LocalizedUnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />
    </>
  );
}
