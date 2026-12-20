export const ARTICLE_CATEGORIES = {
  NOTATION: 'notation',
  COORDINATES: 'coordinates',
  MOVES: 'moves',
  MEMORY: 'memory',
  PRACTICE: 'practice',
} as const;

export type ArticleCategory = (typeof ARTICLE_CATEGORIES)[keyof typeof ARTICLE_CATEGORIES];

export type ArticleSlug =
  | 'algebraic-notation'
  | 'anchor-squares'
  | 'bishop-movement'
  | 'board-symmetry'
  | 'coordinate-confusion'
  | 'de-groot-experiment'
  | 'diagonals'
  | 'fen-notation'
  | 'king-movement'
  | 'knight-movement'
  | 'knight-tour'
  | 'position-memory'
  | 'quadrant-anchors'
  | 'rook-movement'
  | 'square-colors';

type ArticleDifficulty = 'beginner' | 'intermediate' | 'advanced';

export type ArticleMetadata = {
  slug: string;
  title: string;
  excerpt: string;
  description?: string;
  publishedAt: string;
  category: ArticleCategory;
  difficulty: ArticleDifficulty;
  tags: readonly string[];
  order?: number;
};

export type Article = {
  metadata: ArticleMetadata;
  content: string;
};
