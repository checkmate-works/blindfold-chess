import type { ChunkLink } from '@/lib/db/chunk-link-row';

import type { ChunkStatus } from './validation';

/**
 * UI-facing chunk shape used by the puzzle tag picker and detail modal.
 * `label` mirrors `chunks.title` (chunks are not yet localized); having
 * the field named `label` keeps the picker's contract symmetric with
 * `ThemeOption.label`, where the value IS locale-resolved.
 *
 * Distinct from the row shape returned by `getLinkedChunksForPosition`,
 * which preserves the raw `title` column for read-side consumers
 * (detail pages, RelatedTags) that don't go through the picker
 * abstraction.
 */
export type ChunkOption = {
  id: string;
  slug: string;
  label: string;
  representativeFen: string;
  description: string | null;
  /**
   * Lifecycle state of the underlying chunk. Carried so pickers that
   * surface draft rows — the game-move picker, which offers the viewer's
   * own drafts (see `getLinkableChunkOptionsForViewer`), and the
   * already-attached list, which never filtered on status — can mark them
   * as unsettled. Published-only catalogs always report `'published'`.
   */
  status: ChunkStatus;
};

/**
 * What a `ChunkLinkCard` renders, whatever the chunk is linked to: a game's
 * move (`GameChunkItem`, `db/game-chunks.ts`) or a repertoire's position
 * (`RepertoireChunkItem`, `db/repertoire-chunks.ts`). The anchor is left out,
 * so both features share one card without a game/repertoire branch inside it.
 */
export type ChunkLinkCardItem = ChunkLink;

/** What linking a chunk to a game's move or a repertoire's position answers. */
export type AddChunkLinkResult =
  { success: true; id: string; createdAt: string } | { success: false; error: string };

/** What removing such a link answers. */
export type DeleteChunkLinkResult = { success: true } | { success: false; error: string };

/**
 * Which moment of a chunk's life an announcement is about: `created` when a
 * draft is submitted (a call for edit requests), `published` when the chunk
 * reaches its canonical state. The feed row, the followers' notification and
 * the notification's stored metadata all carry it.
 */
export type ChunkLifecycleKind = 'created' | 'published';
