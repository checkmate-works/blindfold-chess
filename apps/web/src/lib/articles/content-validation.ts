import { extractPlainText } from '@/app/admin/articles/_lib/extract-plain-text';
import type { TiptapJsonContent } from '@/app/admin/articles/_lib/types';
import { extractYouTubeVideoId } from '@/app/admin/articles/_lib/youtube';

import { classifyLinkTarget } from '@/lib/content/link-target';

import { MEMBER_ARTICLE_JSON_MAX_BYTES, MEMBER_ARTICLE_TEXT_MAX } from './constants';

/**
 * Deepest nesting a member article body may have, counting the `doc` root as
 * level 1. A paragraph inside a list item inside a list is level 4, so this
 * leaves room for lists nested a few levels deep and refuses documents built
 * only to make the recursive renderer and plain-text walk work hard.
 */
export const MEMBER_ARTICLE_MAX_DEPTH = 12;

/** The node types the member editor produces and the public renderer draws. */
const ALLOWED_NODE_TYPES: ReadonlySet<string> = new Set([
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'hardBreak',
  'text',
  'image',
  'youtube',
  'twitterEmbed',
]);

const ALLOWED_MARK_TYPES: ReadonlySet<string> = new Set([
  'bold',
  'italic',
  'strike',
  'code',
  'link',
]);

const ALLOWED_HEADING_LEVELS: ReadonlySet<unknown> = new Set([2, 3]);
const ALLOWED_IMAGE_SIZES: ReadonlySet<unknown> = new Set(['large', 'small']);
const ALLOWED_IMAGE_ALIGNS: ReadonlySet<unknown> = new Set(['left', 'center', 'right']);
const TWEET_ID_PATTERN = /^\d{1,25}$/;

export type MemberArticleContentValidation =
  { ok: true; doc: TiptapJsonContent; plainText: string } | { ok: false };

type Attrs = Record<string, unknown>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Absent, for an optional attribute: missing, `undefined` or `null` (Tiptap's unset default). */
function isAbsent(value: unknown): boolean {
  return value === undefined || value === null;
}

function readAttrs(node: Record<string, unknown>): Attrs | null | 'invalid' {
  if (isAbsent(node.attrs)) return null;
  return isPlainObject(node.attrs) ? node.attrs : 'invalid';
}

function isValidMark(mark: unknown): boolean {
  if (!isPlainObject(mark) || typeof mark.type !== 'string') return false;
  if (!ALLOWED_MARK_TYPES.has(mark.type)) return false;
  if (!isAbsent(mark.attrs) && !isPlainObject(mark.attrs)) return false;
  if (mark.type === 'link') {
    const href = isPlainObject(mark.attrs) ? mark.attrs.href : undefined;
    if (typeof href !== 'string') return false;
    if (classifyLinkTarget(href, { allowSiteRelative: true }) === 'unsafe') return false;
  }
  return true;
}

/** The per-type attribute rules. Attribute keys not named here are left alone. */
function hasValidAttrs(
  type: string,
  attrs: Attrs | null,
  allowedImageUrls: ReadonlySet<string>
): boolean {
  switch (type) {
    case 'heading':
      return attrs !== null && ALLOWED_HEADING_LEVELS.has(attrs.level);
    case 'image': {
      if (attrs === null || typeof attrs.src !== 'string') return false;
      if (!allowedImageUrls.has(attrs.src)) return false;
      if (!isAbsent(attrs.size) && !ALLOWED_IMAGE_SIZES.has(attrs.size)) return false;
      if (!isAbsent(attrs.align) && !ALLOWED_IMAGE_ALIGNS.has(attrs.align)) return false;
      return true;
    }
    case 'youtube':
      return (
        attrs !== null && typeof attrs.src === 'string' && extractYouTubeVideoId(attrs.src) !== null
      );
    case 'twitterEmbed': {
      if (attrs === null) return false;
      if (!isAbsent(attrs.tweetId)) {
        return typeof attrs.tweetId === 'string' && TWEET_ID_PATTERN.test(attrs.tweetId);
      }
      // Without an id the renderer falls back to a plain link to `url`, so it
      // has to be an absolute http(s) URL, the same rule the renderer applies.
      return typeof attrs.url === 'string' && classifyLinkTarget(attrs.url) !== 'unsafe';
    }
    default:
      return true;
  }
}

function isValidNode(node: unknown, depth: number, allowedImageUrls: ReadonlySet<string>): boolean {
  if (depth > MEMBER_ARTICLE_MAX_DEPTH) return false;
  if (!isPlainObject(node) || typeof node.type !== 'string') return false;
  // `doc` is allowed only as the root, which the caller checks.
  if (node.type === 'doc' || !ALLOWED_NODE_TYPES.has(node.type)) return false;

  if (node.type === 'text' && typeof node.text !== 'string') return false;

  const attrs = readAttrs(node);
  if (attrs === 'invalid') return false;
  if (!hasValidAttrs(node.type, attrs, allowedImageUrls)) return false;

  if (!isAbsent(node.marks)) {
    if (!Array.isArray(node.marks) || !node.marks.every(isValidMark)) return false;
  }

  if (!isAbsent(node.content)) {
    if (!Array.isArray(node.content)) return false;
    for (const child of node.content) {
      if (!isValidNode(child, depth + 1, allowedImageUrls)) return false;
    }
  }
  return true;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Length in characters (code points), so an emoji counts once, not twice. */
export function countCharacters(text: string): number {
  return Array.from(text).length;
}

/**
 * Validate the Tiptap JSON body a member saves, and derive its plain text.
 *
 * @design Why the server checks what the editor already produces
 * Admin saves are not validated: admins are trusted. A member's body arrives
 * from a client the member controls, so nothing about its shape can be
 * assumed. The public renderer already ignores unknown nodes and checks link
 * schemes, so this is not what stops script injection; what it does stop is
 * - an image `src` pointing anywhere: it is handed to `next/image` as is, so
 *   it must be one of the article's own uploads (`allowedImageUrls`, the
 *   `article_images.public_url` values of that article);
 * - a body too large or too deep to store and render cheaply
 *   (`MEMBER_ARTICLE_JSON_MAX_BYTES`, {@link MEMBER_ARTICLE_MAX_DEPTH},
 *   `MEMBER_ARTICLE_TEXT_MAX`);
 * - nodes and marks the member editor does not offer, and link targets the
 *   renderer would refuse anyway, so what is stored is what is drawn.
 *
 * The plain text (`articles.content`) and the excerpt are rebuilt from the
 * JSON here, never taken from the client, because a client could send a
 * plain text that says something other than the body.
 *
 * Attribute keys this function does not know are kept and not refused: the
 * renderer does not read them, and refusing them would break saves whenever
 * an editor extension adds a default attribute.
 */
export function validateMemberArticleContent(
  json: unknown,
  opts: { allowedImageUrls: ReadonlySet<string> }
): MemberArticleContentValidation {
  if (!isPlainObject(json) || json.type !== 'doc') return { ok: false };

  let serialized: string;
  try {
    serialized = JSON.stringify(json);
  } catch {
    // A cycle or a BigInt cannot be stored as JSON at all.
    return { ok: false };
  }
  if (utf8ByteLength(serialized) > MEMBER_ARTICLE_JSON_MAX_BYTES) return { ok: false };

  if (readAttrs(json) === 'invalid') return { ok: false };
  if (!isAbsent(json.marks)) return { ok: false };
  if (!isAbsent(json.content)) {
    if (!Array.isArray(json.content)) return { ok: false };
    for (const child of json.content) {
      if (!isValidNode(child, 2, opts.allowedImageUrls)) return { ok: false };
    }
  }

  const doc = json as TiptapJsonContent;
  const plainText = extractPlainText(doc);
  if (countCharacters(plainText) > MEMBER_ARTICLE_TEXT_MAX) return { ok: false };

  return { ok: true, doc, plainText };
}
