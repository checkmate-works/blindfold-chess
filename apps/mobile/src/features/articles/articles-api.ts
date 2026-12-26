import type {
  MobileArticleSummary,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson, requestMobileJson } from "../../auth/read-mobile-json";
import type { MdBlock } from "../learn/markdown";
import { readArticleBlocks } from "./article-blocks";

// As in `announcements-api.ts`, a 2xx is not proof of a JSON body from our
// API, so every body is checked for the fields the screens use; anything
// else becomes "failed" instead of a rejection. An article's body is read
// into blocks here (`readArticleBlocks`), so no screen draws a tree that
// was not checked.

export type ArticleSummary = MobileArticleSummary;

export type ArticlePage = {
  items: ArticleSummary[];
  page: number;
  totalPages: number;
};

/**
 * An article's body as the screen draws it: Markdown source for
 * `MarkdownView`, or blocks already checked for `MarkdownBlocks`.
 */
export type ArticleBody =
  | { format: "markdown"; source: string }
  | { format: "blocks"; blocks: MdBlock[] };

/** One editorial article (`MobileArticle`), its body read. */
export type Article = ArticleSummary & {
  /** The language of the version sent, which may not be the one asked for. */
  locale: string;
  body: ArticleBody;
};

/** A row of a member's list of articles (`MobileMemberArticleSummary`). */
export type MemberArticleSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: string;
  self: boolean;
  checked: boolean;
};

export type MemberArticlesPage = {
  articles: MemberArticleSummary[];
  page: number;
  hasMore: boolean;
};

/** One member article (`MobileMemberArticle`), its body read. */
export type MemberArticle = MemberArticleSummary & {
  id: string;
  /** `null` on the viewer's own article. */
  author: MobileLeaderboardPlayer | null;
  blocks: MdBlock[];
};

function isSummary(v: unknown): v is ArticleSummary {
  return (
    isRecord(v) &&
    typeof v.slug === "string" &&
    typeof v.title === "string" &&
    typeof v.publishedAt === "string" &&
    typeof v.pinned === "boolean"
  );
}

function readBody(v: unknown): ArticleBody | null {
  if (!isRecord(v)) return null;
  if (v.format === "markdown") {
    return typeof v.source === "string"
      ? { format: "markdown", source: v.source }
      : null;
  }
  if (v.format === "blocks") {
    return {
      format: "blocks",
      blocks: readArticleBlocks(v.blocks, { member: false }),
    };
  }
  // A form of body this build cannot draw.
  return null;
}

/**
 * One row of a list of member articles, or `null` when it is not of the
 * expected shape. Rebuilt from the fields a row draws, so nothing else of
 * another member reaches a component. Used by the home timeline too, whose
 * items carry the same summary.
 */
export function asMemberArticleSummary(
  v: unknown,
): MemberArticleSummary | null {
  if (
    !isRecord(v) ||
    typeof v.slug !== "string" ||
    typeof v.title !== "string" ||
    typeof v.publishedAt !== "string" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean"
  ) {
    return null;
  }
  return {
    slug: v.slug,
    title: v.title,
    excerpt: typeof v.excerpt === "string" ? v.excerpt : null,
    publishedAt: v.publishedAt,
    self: v.self,
    checked: v.checked,
  };
}

function readAuthor(v: unknown): MobileLeaderboardPlayer | null {
  if (
    !isRecord(v) ||
    typeof v.userId !== "string" ||
    typeof v.username !== "string"
  ) {
    return null;
  }
  return {
    userId: v.userId,
    username: v.username,
    displayName: typeof v.displayName === "string" ? v.displayName : null,
    avatarUrl: typeof v.avatarUrl === "string" ? v.avatarUrl : null,
  };
}

/**
 * One page of the editorial articles (`GET /articles`, public), pinned
 * first then newest first, in `locale` where a version exists.
 *
 * Never rejects. "failed" covers a request that did not reach the server, a
 * non-2xx, and a 2xx whose body lacks the page numbers or the item list.
 * Items missing a field are dropped rather than failing the whole page.
 */
export async function fetchArticlePage(
  page: number,
  locale: string,
): Promise<ArticlePage | "failed"> {
  const query = `page=${page}&locale=${encodeURIComponent(locale)}`;
  const result = await readMobileJson(`/articles?${query}`, {
    anonymous: true,
  });
  if ("error" in result) return "failed";
  const body = result.body;
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    typeof body.page !== "number" ||
    typeof body.totalPages !== "number"
  ) {
    return "failed";
  }
  return {
    items: body.items.filter(isSummary),
    page: body.page,
    totalPages: body.totalPages,
  };
}

/**
 * One editorial article with its body (`GET /articles/[slug]`, public).
 *
 * - `"memberArticle"`: the slug is a published member article's, of which
 *   this read sends nothing; a member asks {@link fetchMemberArticle}.
 * - `"notFound"`: no published article has this slug.
 * - `"failed"`: no response, any other refusal, or a body the app cannot
 *   read. Never rejects.
 */
export async function fetchArticle(
  slug: string,
  locale: string,
): Promise<Article | "memberArticle" | "notFound" | "failed"> {
  const result = await requestMobileJson(
    `/articles/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`,
    { anonymous: true },
  );
  if ("error" in result) {
    return result.error === "memberArticle" || result.error === "notFound"
      ? result.error
      : "failed";
  }
  const sent = result.body;
  if (!isRecord(sent) || !isSummary(sent)) return "failed";
  const { body, locale: sentLocale }: Record<string, unknown> = sent;
  const articleBody = readBody(body);
  if (articleBody === null) return "failed";
  return {
    slug: sent.slug,
    title: sent.title,
    publishedAt: sent.publishedAt,
    pinned: sent.pinned,
    // An older answer without it: taken as the language asked for.
    locale: typeof sentLocale === "string" ? sentLocale : locale,
    body: articleBody,
  };
}

/**
 * One member article (`GET /member-articles/[slug]`), for a signed-in
 * member with a username.
 *
 * - `"notFound"`: the article is not one the viewer may be shown, whatever
 *   the reason (the server gives one answer for all of them).
 * - `"signUp"`: the server refused the viewer as signed out or without a
 *   username; the screen offers the account.
 * - `"failed"`: anything else. Never rejects.
 *
 * The body is read as a member's: an image, embed or link the server
 * should not have sent is dropped here too.
 */
export async function fetchMemberArticle(
  slug: string,
): Promise<MemberArticle | "notFound" | "signUp" | "failed"> {
  const result = await requestMobileJson(
    `/member-articles/${encodeURIComponent(slug)}`,
  );
  if ("error" in result) {
    if (result.error === "notFound") return "notFound";
    return result.error === "signedOut" || result.error === "profileRequired"
      ? "signUp"
      : "failed";
  }
  const body = result.body;
  const summary = asMemberArticleSummary(body);
  if (
    summary === null ||
    !isRecord(body) ||
    typeof body.id !== "string" ||
    !isRecord(body.body) ||
    body.body.format !== "blocks"
  ) {
    return "failed";
  }
  const author = readAuthor(body.author);
  // Another member's article without an author the app can name has no one
  // to block: it is not drawn.
  if (!summary.self && author === null) return "failed";
  return {
    ...summary,
    id: body.id,
    author: summary.self ? null : author,
    blocks: readArticleBlocks(body.body.blocks, { member: true }),
  };
}

/**
 * One page of the member articles `username` published, newest first
 * (`GET /members/[username]/articles`). `"notFound"` when the viewer may
 * not be shown the member, as on their profile. Never rejects; rows missing
 * a field are dropped.
 */
export async function fetchMemberArticlesPage(
  username: string,
  page: number,
): Promise<MemberArticlesPage | "notFound" | "failed"> {
  const result = await readMobileJson(
    `/members/${encodeURIComponent(username)}/articles?page=${page}`,
  );
  if ("error" in result) return result.status === 404 ? "notFound" : "failed";
  const body = result.body;
  if (
    !isRecord(body) ||
    !Array.isArray(body.articles) ||
    typeof body.page !== "number" ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    articles: body.articles.flatMap((item) => {
      const summary = asMemberArticleSummary(item);
      return summary ? [summary] : [];
    }),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/** An article's publication date in the app's language ("Nov 28, 2026"). */
export function formatArticleDate(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(language, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
