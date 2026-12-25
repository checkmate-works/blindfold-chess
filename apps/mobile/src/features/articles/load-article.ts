import {
  fetchArticle,
  fetchMemberArticle,
  type Article,
  type MemberArticle,
} from "./articles-api";

/**
 * Who is asking for an article: a signed-in member with a username, anyone
 * else (signed out, or signed in without a username), or not known yet
 * while the account loads.
 */
export type ArticleViewer = "member" | "guest" | "unknown";

/**
 * What the article screen shows for a slug.
 *
 * - `editorial`: the operator's article, for everyone.
 * - `member`: a member's article, for a member.
 * - `signUp`: the slug is a member article's and the viewer is not a member
 *   with a username; the screen offers the account in its place.
 * - `loading`: also while the slug is known to be a member article's and
 *   the account is still loading, so the offer is not shown to a member for
 *   the moment their session takes to come back.
 */
export type ArticleScreenState =
  | { status: "loading" }
  | { status: "editorial"; article: Article }
  | { status: "member"; article: MemberArticle }
  | { status: "signUp" }
  | { status: "notFound" }
  | { status: "failed" };

/**
 * Reads the article `slug` names for the article screen.
 *
 * The web serves editorial and member articles under one address, so a
 * link in a body or an announcement may name either. The public read is
 * tried first, without a token, which is what lets a signed-out reader
 * open an editorial article; only when it answers that the slug is a
 * member article's is the member's read made, and only for a member.
 */
export async function loadArticle(
  slug: string,
  language: string,
  viewer: ArticleViewer,
): Promise<ArticleScreenState> {
  const article = await fetchArticle(slug, language);
  if (article === "notFound" || article === "failed") {
    return { status: article };
  }
  if (article !== "memberArticle") return { status: "editorial", article };

  if (viewer === "unknown") return { status: "loading" };
  if (viewer === "guest") return { status: "signUp" };
  const memberArticle = await fetchMemberArticle(slug);
  if (typeof memberArticle === "string") return { status: memberArticle };
  return { status: "member", article: memberArticle };
}
