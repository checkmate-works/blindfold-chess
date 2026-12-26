'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ChunkOption } from '@/lib/chunks/types';
import type { RepertoireChunkItem } from '@/lib/db/repertoire-chunks';

import { SectionTitle } from '@/app/[locale]/_components';
import { ChunkLinkList } from '@/app/[locale]/_components/chunk-links/ChunkLinkList';
import { ChunkSuggestToggle } from '@/app/[locale]/_components/chunk-links/ChunkSuggestToggle';
import type { Locale } from '@/app/[locale]/_lib/types';

import type { LineChunksUser } from '../_hooks/use-repertoire-chunk-links';
import { useRepertoireChunkLinks } from '../_hooks/use-repertoire-chunk-links';

type Props = {
  repertoireId: string;
  lineNo: number;
  /** 1-based half-move currently in focus (the page's `initialPly`). */
  ply: number;
  /** This position's chunk links only (the page groups `listRepertoireChunks`
   * by `positionKey` and picks the current position's bucket). */
  items: RepertoireChunkItem[];
  /** Chunks selectable in the picker: the published catalog plus the
   * viewer's own drafts (`getLinkableChunkOptionsForViewer`). */
  availableChunks: ChunkOption[];
  currentUser: LineChunksUser | null;
  /** Whether the viewer owns the repertoire (may remove any link). */
  isOwner: boolean;
  locale: Locale;
};

/**
 * Applicable-chunk links for the position on the board — a sibling section to
 * `MoveCommentsSection`, mirroring `sharedGames`'s per-move chunk section
 * (picker + staged list + posted links). See `useRepertoireChunkLinks` for
 * why there is no ply-filtering/reset-on-navigate logic here: the caller
 * passes only the current position's links and keys this component on
 * `positionKey`, so moving to a different position remounts it instead.
 */
export function LineChunksSection({
  repertoireId,
  lineNo,
  ply,
  items,
  availableChunks,
  currentUser,
  isOwner,
  locale,
}: Props) {
  const t = useTranslations('Repertoires.chunks');
  const links = useRepertoireChunkLinks({
    repertoireId,
    lineNo,
    ply,
    items,
    currentUser,
    isOwner,
  });

  return (
    <section className="space-y-4">
      <SectionTitle>{t('title')}</SectionTitle>

      <ChunkSuggestToggle
        count={links.items.length}
        availableChunks={availableChunks}
        staging={links}
        t={t}
        locale={locale}
      />

      {links.items.length > 0 ? (
        <ChunkLinkList
          items={links.items}
          canRemove={links.canRemove}
          onRemove={links.handleRemoveSaved}
          t={t}
          locale={locale}
        />
      ) : (
        <p className="text-muted-foreground">{t('empty')}</p>
      )}
    </section>
  );
}
