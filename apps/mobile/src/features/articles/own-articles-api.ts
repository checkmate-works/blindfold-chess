import type {
  MobileOwnArticleRequest,
  MobileOwnArticleStatus,
  MobileOwnArticleSummary,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import {
  requestMobileJson,
  writeMobileRecord,
} from "../../auth/read-mobile-json";
import {
  type DraftBlock,
  articleMarkdownOf,
  parseArticleMarkdown,
  readDraftBlocks,
} from "./article-markdown";

/**
 * The member's own articles (`/api/mobile/v1/my-articles`): their list in
 * every status, one of them for the editor, and the writes.
 *
 * The editor's text never travels: a save sends the blocks it parses into
 * (`parseArticleMarkdown`), and an article arrives as blocks that are
 * written back as text here (`articleMarkdownOf`).
 *
 * Every call resolves, never rejects: to what the server confirmed, or to
 * `{ error }` with the server's code (`invalidTitle`, `notAvailable`,
 * `removedByModeration`, …), the call's own failure (`signedOut`,
 * `offline`, `unavailable`), or `serverError` for a 2xx answer that is not
 * the shape asked for. The screens turn it into words with
 * {@link ownArticleErrorKey}.
 */
export type OwnArticleFailure = { readonly error: string };

export type OwnArticleSummary = MobileOwnArticleSummary;

export type OwnArticles = {
  /** Whether the member may create, save and publish. */
  canWrite: boolean;
  articles: OwnArticleSummary[];
};

/** One of the member's own articles as the editor opens it. */
export type OwnArticle = OwnArticleSummary & {
  /**
   * The body as the text the editor's field holds, or `null` when the body
   * holds something that text cannot say back (an image, an embed): the
   * screen then offers no editor for it, so a save cannot lose it.
   */
  source: string | null;
};

const STATUSES: ReadonlySet<unknown> = new Set<MobileOwnArticleStatus>([
  "draft",
  "published",
  "removed",
]);

function readSummary(v: unknown): OwnArticleSummary | null {
  if (
    !isRecord(v) ||
    typeof v.id !== "string" ||
    typeof v.slug !== "string" ||
    typeof v.title !== "string" ||
    !STATUSES.has(v.status) ||
    typeof v.updatedAt !== "string"
  ) {
    return null;
  }
  return {
    id: v.id,
    slug: v.slug,
    title: v.title,
    status: v.status as MobileOwnArticleStatus,
    publishedAt: typeof v.publishedAt === "string" ? v.publishedAt : null,
    updatedAt: v.updatedAt,
    checked: v.checked === true,
  };
}

/** The text of the blocks the server sent for editing, or `null` (see {@link OwnArticle}). */
export function sourceOfSentBlocks(blocks: unknown): string | null {
  const draft = readDraftBlocks(blocks);
  return draft === null ? null : articleMarkdownOf(draft);
}

/** `GET /my-articles`. Rows missing a field are dropped, not the list. */
export async function fetchOwnArticles(): Promise<
  OwnArticles | OwnArticleFailure
> {
  const result = await writeMobileRecord("/my-articles", {});
  if ("error" in result) return result;
  const { canWrite, articles } = result.body;
  if (!Array.isArray(articles)) return { error: "serverError" };
  return {
    canWrite: canWrite === true,
    articles: articles.flatMap((row) => readSummary(row) ?? []),
  };
}

/** `GET /my-articles/[id]`; `notFound` for an article that is not the member's (any more). */
export async function fetchOwnArticle(
  id: string,
): Promise<OwnArticle | OwnArticleFailure> {
  const result = await writeMobileRecord(
    `/my-articles/${encodeURIComponent(id)}`,
    {},
  );
  if ("error" in result) return result;
  const summary = readSummary(result.body);
  if (summary === null) return { error: "serverError" };
  return { ...summary, source: sourceOfSentBlocks(result.body.blocks) };
}

/** What the editor's two fields hold. */
export type ArticleDraft = { title: string; source: string };

function requestOf(
  draft: ArticleDraft,
  locale?: string,
): MobileOwnArticleRequest {
  // `DraftBlock` is the part of `MobileArticleBlock` the editor writes.
  const blocks: DraftBlock[] = parseArticleMarkdown(draft.source);
  return {
    title: draft.title,
    blocks,
    ...(locale !== undefined && { locale }),
  };
}

/** `POST /my-articles`: a new draft in the language the app is in. */
export async function createOwnArticle(
  draft: ArticleDraft,
  locale: string,
): Promise<{ id: string } | OwnArticleFailure> {
  const result = await writeMobileRecord("/my-articles", {
    method: "POST",
    body: requestOf(draft, locale),
  });
  if ("error" in result) return result;
  return typeof result.body.id === "string"
    ? { id: result.body.id }
    : { error: "serverError" };
}

async function write(
  path: string,
  method: "PATCH" | "POST" | "DELETE",
  body?: MobileOwnArticleRequest,
): Promise<{ ok: true } | OwnArticleFailure> {
  const result = await requestMobileJson(`/my-articles/${path}`, {
    method,
    ...(body !== undefined && { body }),
  });
  return "error" in result ? result : { ok: true };
}

/** `PATCH /my-articles/[id]`: saves the title and the body. */
export function saveOwnArticle(id: string, draft: ArticleDraft) {
  return write(encodeURIComponent(id), "PATCH", requestOf(draft));
}

/** `POST /my-articles/[id]/publication`: publishes the saved version. */
export function publishOwnArticle(id: string) {
  return write(`${encodeURIComponent(id)}/publication`, "POST");
}

/** `DELETE /my-articles/[id]/publication`: back to a draft. */
export function unpublishOwnArticle(id: string) {
  return write(`${encodeURIComponent(id)}/publication`, "DELETE");
}

/** `DELETE /my-articles/[id]`: deletes the article for good. */
export function deleteOwnArticle(id: string) {
  return write(encodeURIComponent(id), "DELETE");
}

/** The longest title the server takes (`MEMBER_ARTICLE_TITLE_MAX` on the web). */
export const ARTICLE_TITLE_MAX_LENGTH = 120;

/** The server's refusal of a member who has not accepted the current terms, as this API sends it. */
export const OWN_ARTICLE_TERMS_REQUIRED = "termsAcceptanceRequired";

type ErrorWord =
  | "invalidTitle"
  | "invalidContent"
  | "notAvailable"
  | "termsRequired"
  | "removed"
  | "notFound"
  | "rateLimited"
  | "signedOut"
  | "forbidden"
  | "offline"
  | "generic";

const ERROR_WORDS: ReadonlyMap<string, ErrorWord> = new Map<string, ErrorWord>([
  ["invalidTitle", "invalidTitle"],
  ["invalidContent", "invalidContent"],
  ["notAvailable", "notAvailable"],
  [OWN_ARTICLE_TERMS_REQUIRED, "termsRequired"],
  ["moderation.termsAcceptanceRequired", "termsRequired"],
  ["termsVersionMismatch", "termsRequired"],
  ["removedByModeration", "removed"],
  ["notFound", "notFound"],
  ["rateLimited", "rateLimited"],
  ["signedOut", "signedOut"],
  ["banned", "forbidden"],
  ["profileRequired", "forbidden"],
  ["offline", "offline"],
]);

export type OwnArticleErrorKey = `articles.write.errors.${ErrorWord}`;

/**
 * The dictionary key of the words for a refused read or write of the
 * member's own article; a code without words of its own reads as `generic`.
 *
 * Produces one of articles.write.errors.{invalidTitle,invalidContent,
 * notAvailable,termsRequired,removed,notFound,rateLimited,signedOut,
 * forbidden,offline,generic}.
 */
export function ownArticleErrorKey(code: string): OwnArticleErrorKey {
  return `articles.write.errors.${ERROR_WORDS.get(code) ?? "generic"}`;
}
