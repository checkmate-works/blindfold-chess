/**
 * The glossary's categories, in the order both apps list them.
 *
 * Shared because a category one app does not know fails quietly there: the
 * mobile glossary draws one section per entry, so terms of a missing category
 * would not be listed at all, and its theme picker would file them under
 * "general". The web's category pages and colours, and the terms bundled into
 * the mobile app, are typed by this list.
 */
export const GLOSSARY_CATEGORIES = [
  "tactics",
  "strategy",
  "endgame",
  "opening",
  "structure",
  "general",
  /** Coaching rules the AI review links a moment to. */
  "principle",
] as const;

export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];
