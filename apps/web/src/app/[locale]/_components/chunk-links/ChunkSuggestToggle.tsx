'use client';

import { Button } from '@/app/_components';
import type { InterpolatingTranslator } from '@/i18n/translator';
import { FaBrain } from 'react-icons/fa';

import type { ChunkOption } from '@/lib/chunks/types';

import { JoinConversationToggle } from '@/app/[locale]/(public)/topics/_components/JoinConversationToggle';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ChunkPicker } from './ChunkPicker';
import { StagedChunkCard } from './StagedChunkCard';

type Props = {
  /** How many chunks are linked here already. */
  count: number;
  /**
   * Chunks selectable in the picker: the published catalog plus the
   * viewer's own drafts (`getLinkableChunkOptionsForViewer`).
   */
  availableChunks: ChunkOption[];
  /** The chunks picked and not yet sent, as the feature's own hook holds them. */
  staging: {
    readonly staged: ChunkOption[];
    readonly excludedChunkIds: Set<string>;
    readonly submitting: boolean;
    readonly error: string | null;
    readonly stage: (chunk: ChunkOption) => void;
    readonly unstage: (id: string) => void;
    readonly handleSubmit: () => void;
  };
  /**
   * Scoped to the feature's own `chunks` namespace (`sharedGames.chunks`,
   * `Repertoires.chunks`), which hold the same keys.
   */
  t: InterpolatingTranslator;
  locale: Locale;
};

/** "Suggest a chunk": a collapsed button that opens the picker and what was picked. */
export function ChunkSuggestToggle({ count, availableChunks, staging, t, locale }: Props) {
  return (
    <JoinConversationToggle
      count={count}
      joinLabel={t('suggest')}
      icon={<FaBrain aria-hidden="true" className="text-muted-foreground" />}
    >
      <div className="space-y-3">
        <ChunkPicker
          availableChunks={availableChunks}
          linkedChunkIds={staging.excludedChunkIds}
          disabled={staging.submitting}
          onSelect={staging.stage}
          labels={{
            placeholder: t('placeholder'),
            noResults: t('noResults'),
            moreItemsHint: (count: number) => t('moreItemsHint', { count }),
            draft: t('draftBadge'),
          }}
        />

        {staging.staged.length > 0 && (
          <>
            <ul className="space-y-2">
              {staging.staged.map((c) => (
                <StagedChunkCard
                  key={c.id}
                  slug={c.slug}
                  title={c.label}
                  description={c.description}
                  representativeFen={c.representativeFen}
                  badge={c.status === 'draft' ? t('draftBadge') : t('badge')}
                  locale={locale}
                  onRemove={() => staging.unstage(c.id)}
                  removeLabel={t('remove', { title: c.label })}
                />
              ))}
            </ul>
            {staging.error && <p className="text-sm text-destructive">{staging.error}</p>}
            <Button
              variant="primary"
              fullWidth
              onClick={staging.handleSubmit}
              disabled={staging.submitting}
              loading={staging.submitting}
            >
              {staging.submitting ? t('submitting') : t('submit', { count: staging.staged.length })}
            </Button>
          </>
        )}
        {staging.staged.length === 0 && staging.error && (
          <p className="text-sm text-destructive">{staging.error}</p>
        )}
      </div>
    </JoinConversationToggle>
  );
}
