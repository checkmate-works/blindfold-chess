import { MarkdownBlocks, MarkdownView } from "../learn/MarkdownView";
import type { ArticleBody as Body } from "./articles-api";

/**
 * An article's body, in whichever form it is stored: Markdown source goes
 * through the parser the learn articles and announcements use, and blocks
 * the server converted from the editor's document are drawn as they are.
 * Both end in the same parts, so the two forms read alike.
 */
export function ArticleBody({ body }: { body: Body }) {
  return body.format === "markdown" ? (
    <MarkdownView source={body.source} />
  ) : (
    <MarkdownBlocks blocks={body.blocks} />
  );
}
