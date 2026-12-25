/**
 * A member's article as the app edits it (アプリで編集する会員記事の本文) —
 * the two conversions between the editor's document (Tiptap JSON, what
 * `articles.content_json` stores) and the block tree the app sends and is
 * sent (`MobileArticleBlock`).
 *
 * @design Why the app sends blocks and not Markdown text
 * The app's editor is a plain text field in which the author writes a small
 * Markdown. The app parses it itself, draws its preview from the resulting
 * tree, and sends that tree. So what the author previewed is what is saved,
 * the server needs no Markdown parser of its own that could read a mark
 * differently from the app's, and the tree is the one the app already
 * receives when it reads an article (`article-blocks.ts`).
 *
 * @design Only what the text field can hold
 * The app's Markdown has no image and no embed (uploading is the web
 * editor's, and neither has a content check the app could rely on), so a
 * tree that holds one is refused here, and a stored document that holds one
 * is not handed out for editing ({@link toEditableArticleBlocks} answers
 * `null`): saved back from the app it would lose them. The same goes for
 * anything else the tree cannot carry (a code block's language, a node or
 * mark this module does not know). The app then shows the article without
 * the editor and says it is edited on the web.
 *
 * Nothing here decides what a member may store: the document built by
 * {@link articleDocFromBlocks} goes through `validateMemberArticleContent`
 * like the web editor's, in the save itself.
 */
import type { TiptapJsonContent } from '@/app/admin/articles/_lib/types';
import { isPlainObject } from '@blindfold-chess/features/common';
import type { MobileArticleBlock } from '@blindfold-chess/features/mobile-api';

import { MEMBER_ARTICLE_MAX_DEPTH } from '@/lib/articles/content-validation';

import { toMobileArticleBlocks } from './article-blocks';

type Node = Record<string, unknown>;
type Mark = { type: string; attrs?: Record<string, unknown> };
type DocNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: Mark[];
  text?: string;
};

/** Thrown inside the conversion for any shape it does not accept; never leaves this module. */
class Refused extends Error {}

function refuse(): never {
  throw new Refused();
}

function arrayOf(value: unknown): Node[] {
  if (!Array.isArray(value)) refuse();
  return value.map((item) => (isPlainObject(item) ? item : refuse()));
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : refuse();
}

/**
 * The text nodes of a run of inline nodes, `marks` being those of the nodes
 * around them, outermost first. A line break in a text becomes a
 * `hardBreak`, which is how the reading conversion sends one.
 */
function inlineNodes(inline: unknown, marks: Mark[], depth: number): DocNode[] {
  if (depth > MEMBER_ARTICLE_MAX_DEPTH) refuse();
  return arrayOf(inline).flatMap((node): DocNode[] => {
    // Stored innermost first, the order the reading conversion wraps them in.
    const stored = () => (marks.length > 0 ? { marks: marks.toReversed() } : {});
    switch (node.type) {
      case 'text':
        return stringOf(node.text)
          .split('\n')
          .flatMap((text, index): DocNode[] => [
            ...(index > 0 ? [{ type: 'hardBreak' }] : []),
            ...(text === '' ? [] : [{ type: 'text', text, ...stored() }]),
          ]);
      case 'code': {
        const text = stringOf(node.text);
        if (text === '') return [];
        return [{ type: 'text', text, marks: [{ type: 'code' }, ...marks.toReversed()] }];
      }
      case 'bold':
      case 'italic':
      case 'strike':
        return inlineNodes(node.children, [...marks, { type: node.type }], depth + 1);
      case 'link':
        return inlineNodes(
          node.children,
          [...marks, { type: 'link', attrs: { href: stringOf(node.href) } }],
          depth + 1
        );
      default:
        return refuse();
    }
  });
}

function paragraph(inline: unknown, depth: number): DocNode {
  const content = inlineNodes(inline, [], depth + 1);
  return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
}

function blockNode(block: Node, depth: number): DocNode {
  if (depth > MEMBER_ARTICLE_MAX_DEPTH) refuse();
  switch (block.type) {
    case 'heading': {
      if (block.level !== 2 && block.level !== 3) refuse();
      const content = inlineNodes(block.inline, [], depth + 1);
      return {
        type: 'heading',
        attrs: { level: block.level },
        ...(content.length > 0 && { content }),
      };
    }
    case 'paragraph':
      return paragraph(block.inline, depth);
    case 'list': {
      if (typeof block.ordered !== 'boolean') refuse();
      const items = arrayOf(block.items).map((item): DocNode => ({
        type: 'listItem',
        content: [paragraph(item.inline, depth + 1), ...blockNodes(item.children, depth + 2)],
      }));
      if (items.length === 0) refuse();
      if (!block.ordered) return { type: 'bulletList', content: items };
      const { start } = block;
      if (typeof start !== 'number' || !Number.isInteger(start) || start < 0) refuse();
      return { type: 'orderedList', attrs: { start }, content: items };
    }
    case 'quote': {
      const content = blockNodes(block.blocks, depth + 1);
      // The editor's schema has no empty quote.
      return {
        type: 'blockquote',
        content: content.length > 0 ? content : [{ type: 'paragraph' }],
      };
    }
    case 'rule':
      return { type: 'horizontalRule' };
    case 'code': {
      const text = stringOf(block.text);
      return { type: 'codeBlock', ...(text !== '' && { content: [{ type: 'text', text }] }) };
    }
    default:
      // `image`, `embed`, `omitted` and anything unknown: the app's editor
      // cannot have written it.
      return refuse();
  }
}

function blockNodes(blocks: unknown, depth: number): DocNode[] {
  return arrayOf(blocks).map((block) => blockNode(block, depth));
}

/**
 * The editor's document for the blocks the app sent, or `null` when they
 * are not blocks its editor can write (the module TSDoc). The result is
 * still unvalidated as a member's body: the save validates it.
 */
export function articleDocFromBlocks(blocks: unknown): TiptapJsonContent | null {
  try {
    return { type: 'doc', content: blockNodes(blocks, 2) } as TiptapJsonContent;
  } catch (error) {
    if (error instanceof Refused) return null;
    throw error;
  }
}

const EDITABLE_MARKS: ReadonlySet<unknown> = new Set(['bold', 'italic', 'strike', 'code', 'link']);

function hasOnlyEditableMarks(node: Node): boolean {
  if (node.marks === undefined || node.marks === null) return true;
  return (
    Array.isArray(node.marks) &&
    node.marks.every((mark) => isPlainObject(mark) && EDITABLE_MARKS.has(mark.type))
  );
}

function childNodes(node: Node): Node[] | null {
  if (node.content === undefined || node.content === null) return [];
  if (!Array.isArray(node.content) || !node.content.every(isPlainObject)) return null;
  return node.content;
}

function isInlineEditable(node: Node): boolean {
  const children = childNodes(node);
  return (
    children !== null &&
    children.every(
      (child) =>
        (child.type === 'text' && typeof child.text === 'string' && hasOnlyEditableMarks(child)) ||
        child.type === 'hardBreak'
    )
  );
}

function isBlockEditable(node: Node): boolean {
  const children = childNodes(node);
  if (children === null) return false;
  const attrs = isPlainObject(node.attrs) ? node.attrs : {};
  switch (node.type) {
    case 'paragraph':
      return isInlineEditable(node);
    case 'heading':
      return (attrs.level === 2 || attrs.level === 3) && isInlineEditable(node);
    case 'bulletList':
    case 'orderedList':
      return (
        children.length > 0 &&
        children.every((item) => {
          const parts = childNodes(item);
          // An item is its line, then what hangs under it: the only shape
          // the blocks can say back.
          return (
            item.type === 'listItem' &&
            parts !== null &&
            parts[0]?.type === 'paragraph' &&
            parts.every(isBlockEditable)
          );
        })
      );
    case 'blockquote':
      return children.length > 0 && children.every(isBlockEditable);
    case 'codeBlock':
      // The blocks carry a code block's text and nothing else.
      return (
        (attrs.language === undefined || attrs.language === null || attrs.language === '') &&
        children.every((child) => child.type === 'text' && typeof child.text === 'string')
      );
    case 'horizontalRule':
      return true;
    default:
      return false;
  }
}

/**
 * The blocks of the author's own stored document for the app's editor, links
 * included (they are the author's own), or `null` when the document holds
 * something the app's editor cannot write back (the module TSDoc). An
 * article that was never given a body is an empty one.
 */
export function toEditableArticleBlocks(doc: unknown): MobileArticleBlock[] | null {
  if (doc === null || doc === undefined) return [];
  if (!isPlainObject(doc) || doc.type !== 'doc') return null;
  const children = childNodes(doc);
  if (children === null || !children.every(isBlockEditable)) return null;
  // `editorial` keeps the link targets; nothing else differs for a document
  // without images and embeds.
  return toMobileArticleBlocks(doc, 'editorial');
}
