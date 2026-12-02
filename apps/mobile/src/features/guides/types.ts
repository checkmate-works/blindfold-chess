import type { FlatGuide } from "@blindfold-chess/features/dojo-guides";

// Only the flat format is bundled: the app has no chapter screen yet.
export type {
  FlatGuide,
  GuidePage,
  GuideParagraph,
} from "@blindfold-chess/features/dojo-guides";

/**
 * A link card the web shows after a paragraph: an article, a practice, a
 * page of the web app. `href` is the web path without the locale.
 */
export type GuideInlineLink = {
  readonly href: string;
  readonly label: string;
  readonly leadIn?: string;
};

/** The guides of one language, and the few strings their pages need. */
export type GuideLocaleContent = {
  readonly guides: Readonly<Record<string, FlatGuide>>;
  /**
   * Each guide's title by rank: the web's curriculum section the guide
   * teaches ("代数記法の理解"), shown under the rank name in the guide list.
   */
  readonly titles: Readonly<Record<string, string>>;
  /** Keyed `<rank>:<page>:<paragraph>` (1-based page, 0-based paragraph). */
  readonly links: Readonly<Record<string, GuideInlineLink>>;
  readonly strings: {
    /** "教本" — the guides' own name. */
    readonly title: string;
    /** "<link>{rankName}</link>の解説": the heading over a guide. */
    readonly indexTitleWithRank: string;
    readonly prevRank: string;
    readonly nextRank: string;
    readonly diagonalTables: {
      readonly start: string;
      readonly end: string;
      readonly aFileStart: string;
      readonly rank1Start: string;
      readonly rank8Start: string;
    };
  };
};

/** A board or table the web draws after a paragraph, by its component name. */
export type GuideVisualAidRef<Name extends string = string> = {
  readonly component: Name;
  readonly props: Readonly<Record<string, string | readonly string[]>>;
};
