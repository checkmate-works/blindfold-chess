'use client';

import type { InterpolatingTranslator } from '@/i18n/translator';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { groupChunkLinksBySuggester } from '@/lib/chunks/group-chunk-links';
import type { ChunkLinkCardItem } from '@/lib/chunks/types';

import type { Locale } from '@/app/[locale]/_lib/types';

import { ChunkLinkCard } from './ChunkLinkCard';
import { buildChunkLinkCardLabels } from './chunk-link-card-labels';

type Props<T extends ChunkLinkCardItem> = {
  items: T[];
  /** Whether the viewer may unlink a given link (owner / the suggester). */
  canRemove: (item: T) => boolean;
  /** Unlinks a chunk; resolves with a localized `error` on failure. */
  onRemove: (linkId: string) => Promise<{ error?: string }>;
  /** Scoped to the feature's own `chunks` namespace, as {@link buildChunkLinkCardLabels} takes it. */
  t: InterpolatingTranslator;
  locale: Locale;
};

/** The chunks linked to one position; one suggester's run of links is one card. */
export function ChunkLinkList<T extends ChunkLinkCardItem>({
  items,
  canRemove,
  onRemove,
  t,
  locale,
}: Props<T>) {
  const labels = buildChunkLinkCardLabels(t, useTranslations('Common'));
  return (
    <ul className="space-y-6">
      {groupChunkLinksBySuggester(items).map((group) => (
        <ChunkLinkCard
          key={group[0].id}
          items={group}
          badge={t('badge')}
          draftBadge={t('draftBadge')}
          locale={locale}
          canRemove={canRemove}
          onRemove={(item) => onRemove(item.id)}
          labels={labels}
        />
      ))}
    </ul>
  );
}
