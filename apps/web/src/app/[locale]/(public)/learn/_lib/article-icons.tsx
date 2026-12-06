import type { ReactNode } from 'react';

import {
  ChessPieceIcon,
  DiagonalArrowIcon,
  type PieceType,
  PracticeIcon,
  type PracticeIconName,
} from '@blindfold-chess/icons';
import type { IconType } from 'react-icons';
import { LuBookOpen, LuDumbbell, LuFlipHorizontal2, LuMicroscope } from 'react-icons/lu';

import type { ArticleCategory, ArticleSlug } from './types';

/**
 * What an article or category is drawn with. An article that a practice
 * module trains takes that module's line icon, a piece's movement article
 * takes the piece, and the rest take a Lucide icon: Lucide draws on the same
 * 24-unit grid with round caps and joins as `PracticeIcon`, so at the
 * practice icons' 1.5 stroke the two read as one set.
 */
type IconSpec =
  { practice: PracticeIconName } | { piece: PieceType } | { diagonal: true } | { lucide: IconType };

const ARTICLE_ICON_SPECS: Record<ArticleSlug, IconSpec> = {
  'algebraic-notation': { practice: 'algebraic_notation' },
  'anchor-squares': { practice: 'quadrant_anchors' },
  'bishop-movement': { piece: 'b' },
  'board-symmetry': { practice: 'board_symmetry' },
  'coordinate-confusion': { lucide: LuFlipHorizontal2 },
  'de-groot-experiment': { lucide: LuMicroscope },
  diagonals: { diagonal: true },
  'fen-notation': { practice: 'fen' },
  'king-movement': { piece: 'k' },
  'knight-movement': { piece: 'n' },
  'knight-tour': { practice: 'knight_tour' },
  'position-memory': { practice: 'position_memory' },
  'quadrant-anchors': { practice: 'quadrant_anchors' },
  'rook-movement': { piece: 'r' },
  'square-colors': { practice: 'square_colors' },
};

const CATEGORY_ICON_SPECS: Record<ArticleCategory, IconSpec> = {
  notation: { practice: 'algebraic_notation' },
  coordinates: { practice: 'coordinate_quiz' },
  moves: { piece: 'p' },
  memory: { practice: 'position_memory' },
  practice: { lucide: LuDumbbell },
};

/** An article slug the registry does not know yet (a new article before its icon). */
const FALLBACK_SPEC: IconSpec = { lucide: LuBookOpen };

const PRACTICE_STROKE_WIDTH = 1.5;

type IconProps = {
  /** Width and height in px: 24 beside `text-2xl`, 20 beside `text-xl`. */
  size?: number;
  /**
   * Colour for the line icons, `text-primary` by default as on the practice
   * module cards; the piece artwork keeps its own colours.
   */
  className?: string;
};

function renderSpec(
  spec: IconSpec,
  { size = 24, className = 'text-primary' }: IconProps
): ReactNode {
  // Every caller shows the article's or category's name beside the icon.
  if ('practice' in spec) {
    return (
      <PracticeIcon name={spec.practice} size={size} className={className} aria-hidden="true" />
    );
  }
  if ('piece' in spec) {
    return <ChessPieceIcon type={spec.piece} color="w" size={size} aria-hidden="true" />;
  }
  if ('diagonal' in spec) {
    return <DiagonalArrowIcon size={size} className={className} aria-hidden="true" />;
  }
  const Icon = spec.lucide;
  return (
    <Icon
      size={size}
      strokeWidth={PRACTICE_STROKE_WIDTH}
      className={className}
      aria-hidden="true"
    />
  );
}

function isArticleSlug(slug: string): slug is ArticleSlug {
  return Object.hasOwn(ARTICLE_ICON_SPECS, slug);
}

/** The icon of a learn article, for a link that names the article. */
export function ArticleIcon({ slug, ...props }: IconProps & { slug: string }) {
  return renderSpec(isArticleSlug(slug) ? ARTICLE_ICON_SPECS[slug] : FALLBACK_SPEC, props);
}

/** The icon of a learn category, for a link that names the category. */
export function ArticleCategoryIcon({
  category,
  ...props
}: IconProps & { category: ArticleCategory }) {
  return renderSpec(CATEGORY_ICON_SPECS[category], props);
}
