/**
 * A paragraph carrying a bold lead-in heading above its body (e.g. 5kyu's
 * "Step 1 / Step 2 / Step 3" breakdown).
 *
 * This used to be encoded as a single string whose first `\n`-delimited line
 * became the heading. That overloaded `\n`, leaving no way to express an
 * ordinary line break inside a paragraph — an author who broke a line for
 * readability silently got a bold heading instead. Headings are explicit now,
 * which frees `\n` in a plain-string paragraph to mean exactly one line break.
 */
export type GuideHeadingParagraph = {
  readonly heading: string;
  readonly body: string;
};

/**
 * A bulleted list — e.g. 1kyu's enumeration of the objections to memorising
 * openings. Kept as its own shape rather than a `\n`-delimited string so the
 * items stay addressable (and so a line break inside one item remains free to
 * mean a line break).
 */
export type GuideListParagraph = {
  readonly items: readonly string[];
};

/**
 * A plain string renders as prose with `\n` preserved as a line break; a
 * `{ heading, body }` renders as a bold heading followed by its body; an
 * `{ items }` renders as a bulleted list.
 */
export type GuideParagraph =
  string | GuideHeadingParagraph | GuideListParagraph;

export type GuidePage = {
  readonly paragraphs: readonly GuideParagraph[];
};

/** A guide read page by page, shared by web, mobile, and the content bundler. */
export type FlatGuide = {
  readonly format: "flat";
  readonly pages: readonly GuidePage[];
};
