import type { ReactNode } from 'react';

import { Link } from '@/i18n/routing';
import { ChessPieceIcon } from '@blindfold-chess/icons';

import type { TagKind, ThemeOption } from '@/lib/themes/types';
import { buildGlossaryUrlForSlug } from '@/lib/themes/url';

import { TagCardContent } from '@/app/[locale]/_components/TagCardContent';
import type { Locale } from '@/app/[locale]/_lib/types';

type ChunkSummary = {
  id: string;
  /**
   * The chunk's page. Absent for a pattern that is not a row in `chunks` —
   * the dojo exam's hints are constants of the exam — which renders as a
   * static card.
   */
  slug?: string;
  title: string;
  description: string | null;
  representativeFen: string;
};

type Props = {
  themes: ThemeOption[];
  chunks: ChunkSummary[];
  locale: Locale;
  labels: {
    sectionTitle: (count: number) => string;
    badgeTheme: string;
    badgeChunk: string;
  };
  /**
   * Optional affordance rendered at the end of the expanded content — e.g.
   * the "Suggest a pattern" edit-request entry on position detail pages.
   * When set, the section renders even with zero tags so the entry point
   * stays discoverable.
   */
  action?: ReactNode;
};

/**
 * Collapsible section showing the themes (curated glossary terms) and
 * chunks (UGC piece patterns) tagged on a position. Themes lead the
 * list because they're the standard vocabulary; chunks follow as
 * concrete pattern examples. Renders inside a native
 * `<details>/<summary>` so the content is SSR-rendered and crawlable
 * while initially hidden to avoid spoiling puzzle answers.
 */
export function RelatedTags({ themes, chunks, locale, labels, action }: Props) {
  const total = themes.length + chunks.length;
  if (total === 0 && !action) return null;

  return (
    <details className="group">
      <summary className="cursor-pointer select-none list-none flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
        <span className="transition-transform group-open:rotate-90">▶</span>
        <ChessPieceIcon type="p" color="w" size={16} aria-hidden="true" />
        <span>{labels.sectionTitle(total)}</span>
      </summary>

      <div className="mt-3 space-y-3">
        {themes.map((theme) => (
          <RelatedTagCard
            key={`theme-${theme.id}`}
            kind="theme"
            href={buildGlossaryUrlForSlug(theme.slug) as '/glossary'}
            locale={locale}
            previewFen={theme.previewFen}
            label={theme.label}
            description={theme.definition}
            badgeText={labels.badgeTheme}
          />
        ))}
        {chunks.map((chunk) => (
          <RelatedTagCard
            key={`chunk-${chunk.id}`}
            kind="chunk"
            href={chunk.slug ? (`/chunks/${chunk.slug}` as '/chunks/[slug]') : undefined}
            locale={locale}
            previewFen={chunk.representativeFen}
            label={chunk.title}
            description={chunk.description}
            badgeText={labels.badgeChunk}
          />
        ))}
        {action}
      </div>
    </details>
  );
}

export type RelatedTagCardProps = {
  kind: TagKind;
  /**
   * Destination when the card should be a link (detail page). Omit to render
   * a static, non-navigable card — e.g. the puzzle authoring preview, where
   * clicking through mid-author would trip the unsaved-changes guard.
   */
  href?: '/glossary' | '/chunks/[slug]';
  locale?: Locale;
  /**
   * `null` only on theme rows for abstract concepts that have no
   * canonical example position. Chunks always carry a representative
   * FEN, so callers pass that value here.
   */
  previewFen: string | null;
  label: string;
  description: string | null;
  badgeText: string;
};

/**
 * Link (or static) shell around the shared {@link TagCardContent}. The
 * thumbnail fallback for board-less tags ("No Image") lives in the shared
 * content, so this card renders identically to every other tag surface.
 */
export function RelatedTagCard({
  kind,
  href,
  locale,
  previewFen,
  label,
  description,
  badgeText,
}: RelatedTagCardProps) {
  const content = (
    <TagCardContent
      kind={kind}
      previewFen={previewFen}
      label={label}
      description={description}
      badgeText={badgeText}
    />
  );

  const baseClassName = 'flex items-start gap-3 p-3 rounded border border-border';

  if (!href) {
    return <div className={baseClassName}>{content}</div>;
  }

  return (
    <Link
      href={href}
      locale={locale}
      className={`${baseClassName} hover:bg-muted transition-colors`}
    >
      {content}
    </Link>
  );
}
