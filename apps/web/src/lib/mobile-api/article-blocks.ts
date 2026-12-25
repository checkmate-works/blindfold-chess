/**
 * Article body for the app (アプリの記事本文) — the editor's document
 * (Tiptap JSON) as the block tree the app draws
 * (`MobileArticleBlock` in `@blindfold-chess/features/mobile-api`, whose
 * TSDoc says why it is a tree and not Markdown text).
 *
 * @design Converted on the server
 * What the app may show of a member article is decided here, where a rule
 * reaches every build of the app at once: a member article's images, embeds
 * and link targets are dropped before anything is sent, so a build that
 * predates a rule cannot show what the rule forbids. The app holds no
 * knowledge of the editor's node names either, which change with the web's
 * editor and not with the app's releases.
 *
 * @design Nodes this does not know
 * A node of an unknown type is replaced by its children, converted in its
 * place, or dropped when it has none: the web's `TiptapRenderer` does the
 * same. Nothing here trusts a shape. A member's document passed
 * `validateMemberArticleContent` when it was saved, but an editorial one is
 * stored unvalidated, and one bad node must cost that node, not the article.
 */
import { extractYouTubeVideoId } from '@/app/admin/articles/_lib/youtube';
import { isPlainObject } from '@blindfold-chess/features/common';
import type {
  MobileArticleBlock,
  MobileArticleInline,
  MobileArticleListItem,
} from '@blindfold-chess/features/mobile-api';

import type { ArticleOrigin } from '@/lib/articles/constants';
import { classifyLinkTarget } from '@/lib/content/link-target';

/**
 * How deep the conversion follows nested nodes; what lies deeper is dropped.
 * A member's document is at most 12 deep when saved
 * (`MEMBER_ARTICLE_MAX_DEPTH`); this bounds an editorial one, which no save
 * validates, so the recursion here and in the app's renderer stays shallow.
 */
const MAX_DEPTH = 16;

const TWEET_ID_PATTERN = /^\d{1,25}$/;

type Node = Record<string, unknown>;

function childrenOf(node: Node): Node[] {
  return Array.isArray(node.content) ? node.content.filter(isPlainObject) : [];
}

function attrsOf(node: Node): Record<string, unknown> {
  return isPlainObject(node.attrs) ? node.attrs : {};
}

/** The text of a node's descendants, marks ignored: a code block's source. */
function plainText(node: Node, depth: number): string {
  if (depth > MAX_DEPTH) return '';
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : '';
  if (node.type === 'hardBreak') return '\n';
  return childrenOf(node)
    .map((child) => plainText(child, depth + 1))
    .join('');
}

/** One text node with its marks applied, innermost first as the web applies them. */
function textInline(node: Node, origin: ArticleOrigin): MobileArticleInline | null {
  if (typeof node.text !== 'string' || node.text === '') return null;
  const marks = Array.isArray(node.marks) ? node.marks.filter(isPlainObject) : [];

  // Inline code holds text only, so it is the innermost node whatever the
  // order of the marks; the others wrap it.
  let inline: MobileArticleInline = marks.some((mark) => mark.type === 'code')
    ? { type: 'code', text: node.text }
    : { type: 'text', text: node.text };

  for (const mark of marks) {
    switch (mark.type) {
      case 'bold':
      case 'italic':
      case 'strike':
        inline = { type: mark.type, children: [inline] };
        break;
      case 'link': {
        // A member's link is left as its words: nothing checks where it
        // leads, and the app must not be handed the address.
        if (origin === 'member') break;
        const href = isPlainObject(mark.attrs) ? mark.attrs.href : undefined;
        if (typeof href !== 'string') break;
        if (classifyLinkTarget(href, { allowSiteRelative: true }) === 'unsafe') break;
        inline = { type: 'link', href, children: [inline] };
        break;
      }
      default:
        break;
    }
  }
  return inline;
}

/** The running text of a paragraph, heading or the like. */
function inlineOf(node: Node, origin: ArticleOrigin): MobileArticleInline[] {
  return childrenOf(node).flatMap((child): MobileArticleInline[] => {
    if (child.type === 'text') {
      const inline = textInline(child, origin);
      return inline ? [inline] : [];
    }
    if (child.type === 'hardBreak') return [{ type: 'text', text: '\n' }];
    return [];
  });
}

function listItem(node: Node, origin: ArticleOrigin, depth: number): MobileArticleListItem {
  const [first, ...rest] = childrenOf(node);
  // The item's first paragraph is its line; an item that starts with
  // anything else (a nested list) has an empty line and that as its child.
  if (first?.type === 'paragraph') {
    return { inline: inlineOf(first, origin), children: blocksOf(rest, origin, depth + 1) };
  }
  return { inline: [], children: blocksOf(childrenOf(node), origin, depth + 1) };
}

function embedBlock(node: Node, origin: ArticleOrigin): MobileArticleBlock[] {
  if (origin === 'member') return [{ type: 'omitted', kind: 'embed' }];
  const attrs = attrsOf(node);
  if (node.type === 'youtube') {
    const id = typeof attrs.src === 'string' ? extractYouTubeVideoId(attrs.src) : null;
    // Built from the id alone, as the web builds its player's address.
    return id
      ? [{ type: 'embed', provider: 'youtube', url: `https://www.youtube.com/watch?v=${id}` }]
      : [];
  }
  if (typeof attrs.tweetId === 'string' && TWEET_ID_PATTERN.test(attrs.tweetId)) {
    return [{ type: 'embed', provider: 'x', url: `https://x.com/i/status/${attrs.tweetId}` }];
  }
  return typeof attrs.url === 'string' && classifyLinkTarget(attrs.url) === 'external'
    ? [{ type: 'embed', provider: 'x', url: attrs.url }]
    : [];
}

function imageBlock(node: Node, origin: ArticleOrigin): MobileArticleBlock[] {
  // No content check looks at an image a member uploads, so none is sent;
  // the app says one was left out.
  if (origin === 'member') return [{ type: 'omitted', kind: 'image' }];
  const attrs = attrsOf(node);
  if (typeof attrs.src !== 'string' || attrs.src === '') return [];
  if (classifyLinkTarget(attrs.src, { allowSiteRelative: true }) === 'unsafe') return [];
  return [{ type: 'image', alt: typeof attrs.alt === 'string' ? attrs.alt : '', src: attrs.src }];
}

function blockOf(node: Node, origin: ArticleOrigin, depth: number): MobileArticleBlock[] {
  if (depth > MAX_DEPTH) return [];
  switch (node.type) {
    case 'heading': {
      const level = attrsOf(node).level;
      return [
        {
          type: 'heading',
          level: typeof level === 'number' && level >= 1 && level <= 6 ? level : 2,
          inline: inlineOf(node, origin),
        },
      ];
    }
    case 'paragraph':
      return [{ type: 'paragraph', inline: inlineOf(node, origin) }];
    case 'bulletList':
    case 'orderedList': {
      const start = attrsOf(node).start;
      return [
        {
          type: 'list',
          ordered: node.type === 'orderedList',
          start: typeof start === 'number' && Number.isInteger(start) ? start : 1,
          items: childrenOf(node)
            .filter((child) => child.type === 'listItem')
            .map((child) => listItem(child, origin, depth + 1)),
        },
      ];
    }
    case 'blockquote':
      return [{ type: 'quote', blocks: blocksOf(childrenOf(node), origin, depth + 1) }];
    case 'codeBlock':
      return [{ type: 'code', text: plainText(node, depth) }];
    case 'horizontalRule':
      return [{ type: 'rule' }];
    case 'image':
      return imageBlock(node, origin);
    case 'youtube':
    case 'twitterEmbed':
      return embedBlock(node, origin);
    case 'text': {
      // Text straight under a block container (not a shape the editor
      // writes) still reads as a paragraph rather than vanishing.
      const inline = textInline(node, origin);
      return inline ? [{ type: 'paragraph', inline: [inline] }] : [];
    }
    default:
      return blocksOf(childrenOf(node), origin, depth + 1);
  }
}

function blocksOf(nodes: Node[], origin: ArticleOrigin, depth: number): MobileArticleBlock[] {
  return nodes.flatMap((node) => blockOf(node, origin, depth));
}

/**
 * The block tree of an article's stored document (`articles.content_json`)
 * for the app. `origin` decides what is left out (the module TSDoc):
 * everything of an editorial article is sent, and of a member article no
 * image, no embed and no link target.
 *
 * Anything that is not a document (`null`, a string, an array) is an empty
 * body, not an error: the article's title and date still show.
 */
export function toMobileArticleBlocks(doc: unknown, origin: ArticleOrigin): MobileArticleBlock[] {
  if (!isPlainObject(doc)) return [];
  return blocksOf(childrenOf(doc), origin, 1);
}
