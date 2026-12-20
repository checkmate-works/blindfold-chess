import { learnContents } from "@blindfold-chess/features/practice-articles";

import { TabScrollView } from "../../components";
import { GUIDE_RANKS } from "../../features/guides/content";
import { LearnToc } from "../../features/learn/LearnToc";
import { LEARN_ARTICLES } from "../../features/learn/generated/articles";

/**
 * The learn contents: a table of contents by rank, in ladder order, then
 * the columns. It is a root-stack screen, not a tab: the contents are what
 * each rank's "Learn" stage holds, so the dojo opens them, from the last
 * row of a rank's screen and from a rank's "Learn" cell. Guides and articles ship
 * with the app (see `scripts/bundle-guides.ts` and
 * `scripts/bundle-learn-content.ts`), so the screen works offline. It
 * scrolls in a `TabScrollView`, which root-stack screens use as well.
 *
 * @description
 * A rank's section opens with its guide (教本), the reading that is the
 * learn stage of every rank and where a rank's "Learn" cell sends the
 * player, then the articles its requirements' practices build on. Each
 * article is placed once only, under the first rank (in ladder order) that
 * asks for it, so the contents split the articles and a player can tell
 * how much is left to read; a rank's own screen lists every article it
 * needs, repeats included. The articles no rank asks for are the columns,
 * in the last section. A rank with neither a guide nor an article (1dan
 * today) has no section, since a heading with nothing under it leads
 * nowhere. The order is `learnContents`'s, shared with the web's `/learn`;
 * the layout is `LearnToc`'s.
 *
 * The glossary list (`learn/glossary`) is built but has no entry here: it
 * is held back from the first release, so nothing links to it. A guide's
 * term links still open a single term's sheet.
 */
export default function LearnContentsScreen() {
  return (
    <TabScrollView>
      <LearnToc toc={learnContents(GUIDE_RANKS, LEARN_ARTICLES)} />
    </TabScrollView>
  );
}
