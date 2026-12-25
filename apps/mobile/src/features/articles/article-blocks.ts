import { isRecord } from "../../auth/json-guards";
import type { MdBlock, MdInline, MdListItem } from "../learn/markdown";

/**
 * Reads an article body the server sent as a block tree
 * (`MobileArticleBlock` in `@blindfold-chess/features/mobile-api`) into the
 * blocks `MarkdownBlocks` draws.
 *
 * @description
 * A 2xx is no proof the body came from our API, and a newer server may send
 * kinds of block this build has never heard of, so nothing here trusts a
 * shape: a block or inline node that is not one of the known kinds, or
 * lacks a field its kind needs, is left out, and the blocks around it still
 * show. An article with one strange block loses that block, never the page.
 *
 * `member` reads a member article. The server already leaves images,
 * embeds and link targets out of one; this drops them again should they
 * arrive all the same (an `image` or `embed` becomes `omitted`, a `link`
 * its words), so that what a member article may show does not rest on the
 * server alone.
 */
export function readArticleBlocks(
  value: unknown,
  options: { member: boolean },
): MdBlock[] {
  return readBlocks(value, options.member, 1);
}

/**
 * How deep nested blocks and inline nodes are followed. The server sends at
 * most 16 levels; deeper than this is not an article, and is dropped before
 * the renderer would recurse through it.
 */
const MAX_DEPTH = 24;

function readBlocks(value: unknown, member: boolean, depth: number): MdBlock[] {
  if (!Array.isArray(value) || depth > MAX_DEPTH) return [];
  return value.flatMap((item): MdBlock[] => {
    const block = readBlock(item, member, depth);
    return block ? [block] : [];
  });
}

function readBlock(
  value: unknown,
  member: boolean,
  depth: number,
): MdBlock | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case "heading":
      return {
        type: "heading",
        level:
          typeof value.level === "number" &&
          Number.isInteger(value.level) &&
          value.level >= 1 &&
          value.level <= 6
            ? value.level
            : 2,
        inline: readInline(value.inline, member, depth + 1),
      };
    case "paragraph":
      return {
        type: "paragraph",
        inline: readInline(value.inline, member, depth + 1),
      };
    case "list":
      return {
        type: "list",
        ordered: value.ordered === true,
        start:
          typeof value.start === "number" && Number.isInteger(value.start)
            ? value.start
            : 1,
        items: Array.isArray(value.items)
          ? value.items.flatMap((item): MdListItem[] =>
              isRecord(item)
                ? [
                    {
                      inline: readInline(item.inline, member, depth + 1),
                      children: readBlocks(item.children, member, depth + 1),
                    },
                  ]
                : [],
            )
          : [],
      };
    case "quote":
      return {
        type: "quote",
        blocks: readBlocks(value.blocks, member, depth + 1),
      };
    case "rule":
      return { type: "rule" };
    case "code":
      return typeof value.text === "string"
        ? { type: "code", text: value.text }
        : null;
    case "image":
      if (member) return { type: "omitted", kind: "image" };
      return typeof value.src === "string"
        ? {
            type: "image",
            alt: typeof value.alt === "string" ? value.alt : "",
            src: value.src,
          }
        : null;
    case "embed":
      if (member) return { type: "omitted", kind: "embed" };
      return (value.provider === "youtube" || value.provider === "x") &&
        typeof value.url === "string" &&
        value.url.startsWith("https://")
        ? { type: "embed", provider: value.provider, url: value.url }
        : null;
    case "omitted":
      return value.kind === "image" || value.kind === "embed"
        ? { type: "omitted", kind: value.kind }
        : null;
    default:
      return null;
  }
}

function readInline(
  value: unknown,
  member: boolean,
  depth: number,
): MdInline[] {
  if (!Array.isArray(value) || depth > MAX_DEPTH) return [];
  return value.flatMap((item): MdInline[] => {
    if (!isRecord(item)) return [];
    switch (item.type) {
      case "text":
        return typeof item.text === "string"
          ? [{ type: "text", text: item.text }]
          : [];
      case "code":
        return typeof item.text === "string"
          ? [{ type: "code", text: item.text }]
          : [];
      case "bold":
      case "italic":
      case "strike":
        return [
          {
            type: item.type,
            children: readInline(item.children, member, depth + 1),
          },
        ];
      case "link": {
        const children = readInline(item.children, member, depth + 1);
        // A member's link is its words; so is one without an address.
        return member || typeof item.href !== "string"
          ? children
          : [{ type: "link", href: item.href, children }];
      }
      default:
        return [];
    }
  });
}
