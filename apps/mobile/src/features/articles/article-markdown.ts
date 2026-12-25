/**
 * The Markdown a member writes an article in (記事を書くための Markdown) —
 * the text of the editor's field read into the blocks the server stores
 * ({@link parseArticleMarkdown}), and an article's blocks written back as
 * that text ({@link articleMarkdownOf}).
 *
 * @description
 * What it has is what the web's editor offers a member, less the image and
 * the embeds: `##` and `###` headings, paragraphs (a line break inside one
 * stays a line break), `-` and `1.` lists nested by indentation, `>` quotes,
 * `---`, fenced code, and in a line `**bold**`, `*italic*`, `~~strike~~`,
 * `` `code` `` and `[words](address)`. A backslash makes the mark after it
 * plain text, and a line that is only a backslash is an empty paragraph.
 *
 * It is not the parser of the bundled lessons (`features/learn/markdown.ts`),
 * on purpose: that one reads the operator's files, with tables, images and
 * math, and joins the lines of a paragraph with a space. An author's line
 * break must stay one, and nothing an author types may become an image.
 *
 * @design The app sends blocks, not this text
 * The preview is drawn from the parsed blocks and the same blocks are sent
 * (`own-articles-api.ts`), so what the author previewed is what is saved.
 *
 * @design An article this text cannot say back
 * An article written in the web's editor may hold what the text cannot
 * express exactly (two lists in a row, an italic that starts with a space).
 * {@link articleMarkdownOf} writes the text, reads it again and answers
 * `null` unless that gives the same article; the screen then offers no
 * editor for the body, so a save from the app never changes what the author
 * did not touch.
 */

export type DraftInline =
  | { type: "text"; text: string }
  | { type: "bold" | "italic" | "strike"; children: DraftInline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: DraftInline[] };

export type DraftListItem = { inline: DraftInline[]; children: DraftBlock[] };

export type DraftBlock =
  | { type: "heading"; level: 2 | 3; inline: DraftInline[] }
  | { type: "paragraph"; inline: DraftInline[] }
  | { type: "list"; ordered: boolean; start: number; items: DraftListItem[] }
  | { type: "quote"; blocks: DraftBlock[] }
  | { type: "rule" }
  | { type: "code"; text: string };

/** Quotes and lists nested deeper than this are read as plain paragraphs; the server refuses deeper bodies anyway. */
const MAX_NESTING = 8;

// ---------------------------------------------------------------------------
// Inline text
// ---------------------------------------------------------------------------

/**
 * Marks opened inside marks deeper than this are read as text. No article
 * needs more than the four there are; the bound keeps a line of nothing but
 * openers from recursing once per character.
 */
const MAX_MARK_NESTING = 8;

type Closer = "**" | "*" | "~~" | "]";

/** The characters a backslash turns into plain text. */
const ESCAPABLE = new Set("\\`*~[]()#>-+.!_");

const LINK_TARGET = /^\(([^()\s]+)\)/;

function starsAt(source: string, index: number): number {
  let count = 0;
  while (source[index + count] === "*") count += 1;
  return count;
}

class InlineParser {
  /** Openers known to have no closer, so that each is searched once. */
  private readonly unclosed = new Set<string>();

  /**
   * Where each closer last occurs: an opener after it has none, and is not
   * searched for, so a line of nothing but openers is read in one pass.
   */
  private readonly lastCloser: Record<Closer, number>;

  constructor(private readonly source: string) {
    this.lastCloser = {
      "**": source.lastIndexOf("**"),
      "*": source.lastIndexOf("*"),
      "~~": source.lastIndexOf("~~"),
      "]": source.lastIndexOf("]"),
    };
  }

  private canClose(at: number, mark: Closer, depth: number): boolean {
    return (
      depth < MAX_MARK_NESTING &&
      this.lastCloser[mark] >= at + mark.length &&
      !this.unclosed.has(`${mark}${at}`)
    );
  }

  parse(): DraftInline[] {
    return this.until(0, null, 0)?.nodes ?? [];
  }

  private closesAt(index: number, closer: Closer): boolean {
    const { source } = this;
    if (!source.startsWith(closer, index)) return false;
    // Inside an italic, exactly two stars open a bold; one or three end it
    // (three: the italic, then the bold around it).
    if (closer === "*") return starsAt(source, index) !== 2;
    return true;
  }

  /** The nodes from `start` up to `closer`, or null when it never comes. */
  private until(
    start: number,
    closer: Closer | null,
    depth: number,
  ): { nodes: DraftInline[]; end: number } | null {
    const { source } = this;
    const nodes: DraftInline[] = [];
    let text = "";
    const flush = () => {
      if (text !== "") nodes.push({ type: "text", text });
      text = "";
    };
    const open = (
      at: number,
      mark: "**" | "*" | "~~",
      type: "bold" | "italic" | "strike",
    ): number | null => {
      const key = `${mark}${at}`;
      if (!this.canClose(at, mark, depth)) return null;
      const inner = this.until(at + mark.length, mark, depth + 1);
      if (inner === null || inner.nodes.length === 0) {
        if (inner === null) this.unclosed.add(key);
        return null;
      }
      flush();
      nodes.push({ type, children: inner.nodes });
      return inner.end;
    };

    let i = start;
    while (i < source.length) {
      if (closer !== null && this.closesAt(i, closer)) {
        flush();
        return { nodes, end: i + closer.length };
      }
      const char = source[i];
      if (char === "\\" && ESCAPABLE.has(source[i + 1] ?? "")) {
        text += source[i + 1];
        i += 2;
        continue;
      }
      if (char === "`") {
        const end = source.indexOf("`", i + 1);
        if (end > i + 1) {
          flush();
          nodes.push({ type: "code", text: source.slice(i + 1, end) });
          i = end + 1;
          continue;
        }
      } else if (source.startsWith("**", i)) {
        const end = open(i, "**", "bold");
        if (end !== null) {
          i = end;
          continue;
        }
        text += "**";
        i += 2;
        continue;
      } else if (source.startsWith("~~", i)) {
        const end = open(i, "~~", "strike");
        if (end !== null) {
          i = end;
          continue;
        }
        text += "~~";
        i += 2;
        continue;
      } else if (char === "*") {
        // `2 * 3` is a product, not the start of an italic.
        const next = source[i + 1];
        const end =
          next !== undefined && !/\s/.test(next)
            ? open(i, "*", "italic")
            : null;
        if (end !== null) {
          i = end;
          continue;
        }
      } else if (char === "[") {
        const key = `]${i}`;
        const tried = this.canClose(i, "]", depth);
        const inner = tried ? this.until(i + 1, "]", depth + 1) : null;
        if (tried && inner === null) this.unclosed.add(key);
        const target = inner && source.slice(inner.end).match(LINK_TARGET);
        if (inner && target && inner.nodes.length > 0) {
          flush();
          nodes.push({ type: "link", href: target[1], children: inner.nodes });
          i = inner.end + target[0].length;
          continue;
        }
      }
      text += char;
      i += 1;
    }
    if (closer !== null) return null;
    flush();
    return { nodes, end: i };
  }
}

function parseInline(source: string): DraftInline[] {
  return new InlineParser(source).parse();
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^-{3,}\s*$/;
const LIST_ITEM = /^([-*+]|\d{1,9}\.)\s+(.*)$/;
const FENCE = "```";
/** The line that stands for an empty paragraph. */
const EMPTY_PARAGRAPH = "\\";

function isBlank(line: string): boolean {
  return line.trim() === "";
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** Whether a line starts a block of its own, so that it ends a paragraph. */
function startsBlock(line: string): boolean {
  return (
    HEADING.test(line) ||
    RULE.test(line) ||
    LIST_ITEM.test(line) ||
    line.startsWith(">") ||
    line.startsWith(FENCE)
  );
}

function isOrdered(marker: string): boolean {
  return marker.endsWith(".");
}

function parseBlocks(lines: string[], depth: number): DraftBlock[] {
  const blocks: DraftBlock[] = [];
  const nested = depth < MAX_NESTING;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i += 1;
      continue;
    }

    if (line.startsWith(FENCE)) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trimEnd() !== FENCE) {
        body.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "code", text: body.join("\n") });
      i += 1;
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({
        type: "heading",
        // The web's editor offers a member these two levels.
        level: heading[1].length <= 2 ? 2 : 3,
        inline: parseInline(heading[2].trimEnd()),
      });
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }

    if (nested && line.startsWith(">")) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        quoted.push(lines[i].replace(/^> ?/, ""));
        i += 1;
      }
      blocks.push({ type: "quote", blocks: parseBlocks(quoted, depth + 1) });
      continue;
    }

    const first = nested ? line.match(LIST_ITEM) : null;
    if (first) {
      const ordered = isOrdered(first[1]);
      const items: DraftListItem[] = [];
      while (i < lines.length) {
        const item = lines[i].match(LIST_ITEM);
        if (!item || isOrdered(item[1]) !== ordered) break;
        i += 1;
        // What is indented under the marker belongs to the item, blank
        // lines included when more of it follows them.
        const under: string[] = [];
        while (i < lines.length) {
          if (isBlank(lines[i])) {
            let next = i + 1;
            while (next < lines.length && isBlank(lines[next])) next += 1;
            if (next >= lines.length || indentOf(lines[next]) < 2) break;
            under.push("");
            i += 1;
            continue;
          }
          if (indentOf(lines[i]) < 2) break;
          under.push(lines[i]);
          i += 1;
        }
        const indent = Math.min(
          ...under.filter((l) => !isBlank(l)).map(indentOf),
        );
        const dedented = under.map((l) => l.slice(indent));
        // Lines right under the item's first continue its text.
        const text = [item[2]];
        let rest = 0;
        while (
          rest < dedented.length &&
          !isBlank(dedented[rest]) &&
          !startsBlock(dedented[rest])
        ) {
          text.push(dedented[rest]);
          rest += 1;
        }
        items.push({
          inline: parseInline(text.map((l) => l.trimEnd()).join("\n")),
          children: parseBlocks(dedented.slice(rest), depth + 1),
        });
        // A blank line between two items of one list does not end it.
        let next = i;
        while (next < lines.length && isBlank(lines[next])) next += 1;
        const following = next < lines.length && lines[next].match(LIST_ITEM);
        if (following && isOrdered(following[1]) === ordered) i = next;
      }
      blocks.push({
        type: "list",
        ordered,
        start: ordered ? parseInt(first[1], 10) : 1,
        items,
      });
      continue;
    }

    const paragraph = [line.trimEnd()];
    i += 1;
    while (
      i < lines.length &&
      !isBlank(lines[i]) &&
      !(nested && startsBlock(lines[i])) &&
      !(!nested && (lines[i].startsWith(FENCE) || HEADING.test(lines[i])))
    ) {
      paragraph.push(lines[i].trimEnd());
      i += 1;
    }
    blocks.push({
      type: "paragraph",
      inline:
        paragraph.length === 1 && paragraph[0] === EMPTY_PARAGRAPH
          ? []
          : parseInline(paragraph.join("\n")),
    });
  }
  return blocks;
}

/** The blocks of what the author typed. Never throws: text that is no mark is text. */
export function parseArticleMarkdown(source: string): DraftBlock[] {
  return parseBlocks(source.replace(/\r\n?/g, "\n").split("\n"), 0);
}

// ---------------------------------------------------------------------------
// Blocks back to text
// ---------------------------------------------------------------------------

/** One stretch of text with the marks on it: the form two trees are compared in. */
type Run = {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  href: string | null;
};

type Marks = Omit<Run, "text">;

const NO_MARKS: Marks = {
  bold: false,
  italic: false,
  strike: false,
  code: false,
  href: null,
};

function sameMarks(a: Marks, b: Marks): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.strike === b.strike &&
    a.code === b.code &&
    a.href === b.href
  );
}

function runsOf(inline: DraftInline[], marks: Marks = NO_MARKS): Run[] {
  const runs: Run[] = [];
  const push = (run: Run) => {
    if (run.text === "") return;
    const last = runs.at(-1);
    if (last && sameMarks(last, run)) last.text += run.text;
    else runs.push(run);
  };
  for (const node of inline) {
    switch (node.type) {
      case "text":
        push({ ...marks, text: node.text });
        break;
      case "code":
        push({ ...marks, code: true, text: node.text });
        break;
      case "link":
        runsOf(node.children, { ...marks, href: node.href }).forEach(push);
        break;
      default:
        runsOf(node.children, { ...marks, [node.type]: true }).forEach(push);
    }
  }
  return runs;
}

/** Thrown for a tree the text cannot say; never leaves this module. */
class Unwritable extends Error {}

function escapeText(text: string): string {
  return text.replace(/[\\`*~[\]]/g, "\\$&");
}

/** The marks in the order they are opened, outermost first. */
const LEVELS: {
  on: (run: Run) => unknown;
  wrap: (inner: string, run: Run) => string;
}[] = [
  { on: (run) => run.href, wrap: (inner, run) => `[${inner}](${run.href})` },
  { on: (run) => run.bold, wrap: (inner) => `**${inner}**` },
  { on: (run) => run.strike, wrap: (inner) => `~~${inner}~~` },
  { on: (run) => run.italic, wrap: (inner) => `*${inner}*` },
];

function writeRuns(runs: Run[], level: number): string {
  if (level === LEVELS.length) {
    return runs
      .map((run) => {
        if (!run.code) return escapeText(run.text);
        if (run.text.includes("`") || run.text.includes("\n")) {
          throw new Unwritable();
        }
        return `\`${run.text}\``;
      })
      .join("");
  }
  const { on, wrap } = LEVELS[level];
  let out = "";
  let i = 0;
  while (i < runs.length) {
    const value = on(runs[i]);
    let end = i + 1;
    while (end < runs.length && on(runs[end]) === value) end += 1;
    const inner = writeRuns(runs.slice(i, end), level + 1);
    out += value ? wrap(inner, runs[i]) : inner;
    i = end;
  }
  return out;
}

/** A line of running text that would read as a block is given a backslash. */
function guardLine(line: string): string {
  if (line === EMPTY_PARAGRAPH) return `\\${line}`;
  if (/^(#{1,6}\s|>|[-+]\s|-{3,}\s*$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d{1,9})\.(\s)/, "$1\\.$2");
}

/**
 * The lines of a run of inline text. `afterMarker`: the first line follows
 * a heading's or a list item's marker, where the parser reads no block, so
 * it is left as written ("- 6. Bg5" stays, where a paragraph's "6. Bg5"
 * becomes "6\. Bg5").
 */
function writeInline(inline: DraftInline[], afterMarker = false): string[] {
  return writeRuns(runsOf(inline), 0)
    .split("\n")
    .map((line, index) =>
      afterMarker && index === 0 ? line : guardLine(line),
    );
}

function indent(lines: string[], width: number): string[] {
  const pad = " ".repeat(width);
  return lines.map((line) => (line === "" ? "" : pad + line));
}

function writeBlock(block: DraftBlock): string[] {
  switch (block.type) {
    case "heading":
      return [
        `${"#".repeat(block.level)} ${writeInline(block.inline, true).join(" ")}`,
      ];
    case "paragraph": {
      const lines = writeInline(block.inline);
      return lines.join("") === "" ? [EMPTY_PARAGRAPH] : lines;
    }
    case "rule":
      return ["---"];
    case "code":
      return [FENCE, ...block.text.split("\n"), FENCE];
    case "quote":
      return writeBlocks(block.blocks).map((line) =>
        line === "" ? ">" : `> ${line}`,
      );
    case "list":
      return block.items.flatMap((item, index) => {
        const marker = block.ordered ? `${block.start + index}. ` : "- ";
        const [first = "", ...more] = writeInline(item.inline, true);
        const children = writeBlocks(item.children);
        // A paragraph under the item needs a blank line before it, or it
        // would read as more of the item's own text.
        const gap =
          children.length > 0 && item.children[0].type === "paragraph"
            ? [""]
            : [];
        return [
          marker + first,
          ...indent([...more, ...gap, ...children], marker.length),
        ];
      });
  }
}

function writeBlocks(blocks: DraftBlock[]): string[] {
  return blocks.flatMap((block, index) => [
    ...(index > 0 ? [""] : []),
    ...writeBlock(block),
  ]);
}

function canonical(blocks: DraftBlock[]): unknown {
  return blocks.map((block): unknown => {
    switch (block.type) {
      case "heading":
      case "paragraph":
        return { ...block, inline: runsOf(block.inline) };
      case "list":
        return {
          ...block,
          items: block.items.map((item) => ({
            inline: runsOf(item.inline),
            children: canonical(item.children),
          })),
        };
      case "quote":
        return { type: "quote", blocks: canonical(block.blocks) };
      default:
        return block;
    }
  });
}

/** Whether two bodies are the same article, however their marks are nested. */
export function sameArticleBlocks(a: DraftBlock[], b: DraftBlock[]): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

/**
 * The text of an article's blocks for the editor's field, or `null` when the
 * text would not read back as the same article (the module TSDoc).
 */
export function articleMarkdownOf(blocks: DraftBlock[]): string | null {
  let text: string;
  try {
    text = writeBlocks(blocks).join("\n");
  } catch (error) {
    if (error instanceof Unwritable) return null;
    throw error;
  }
  return sameArticleBlocks(parseArticleMarkdown(text), blocks) ? text : null;
}

// ---------------------------------------------------------------------------
// Blocks the server sent
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readInline(value: unknown, depth: number): DraftInline[] | null {
  if (!Array.isArray(value) || depth > 32) return null;
  const nodes: DraftInline[] = [];
  for (const node of value) {
    if (!isRecord(node)) return null;
    if (
      (node.type === "text" || node.type === "code") &&
      typeof node.text === "string"
    ) {
      nodes.push({ type: node.type, text: node.text });
      continue;
    }
    const children = readInline(node.children, depth + 1);
    if (children === null) return null;
    if (
      node.type === "bold" ||
      node.type === "italic" ||
      node.type === "strike"
    ) {
      nodes.push({ type: node.type, children });
    } else if (node.type === "link" && typeof node.href === "string") {
      nodes.push({ type: "link", href: node.href, children });
    } else {
      return null;
    }
  }
  return nodes;
}

/**
 * The blocks of the author's own article as the server sent them for
 * editing, or `null` when anything in them is not a block this editor
 * writes: a kind added to the server later must switch the editor off, not
 * be dropped by a save.
 */
export function readDraftBlocks(
  value: unknown,
  depth = 0,
): DraftBlock[] | null {
  if (!Array.isArray(value) || depth > 32) return null;
  const blocks: DraftBlock[] = [];
  for (const block of value) {
    if (!isRecord(block)) return null;
    switch (block.type) {
      case "heading":
      case "paragraph": {
        const inline = readInline(block.inline, 0);
        if (inline === null) return null;
        if (block.type === "paragraph") {
          blocks.push({ type: "paragraph", inline });
        } else if (block.level === 2 || block.level === 3) {
          blocks.push({ type: "heading", level: block.level, inline });
        } else {
          return null;
        }
        break;
      }
      case "list": {
        if (
          typeof block.ordered !== "boolean" ||
          typeof block.start !== "number" ||
          !Array.isArray(block.items)
        ) {
          return null;
        }
        const items: DraftListItem[] = [];
        for (const item of block.items) {
          if (!isRecord(item)) return null;
          const inline = readInline(item.inline, 0);
          const children = readDraftBlocks(item.children, depth + 1);
          if (inline === null || children === null) return null;
          items.push({ inline, children });
        }
        blocks.push({
          type: "list",
          ordered: block.ordered,
          start: block.ordered ? block.start : 1,
          items,
        });
        break;
      }
      case "quote": {
        const inner = readDraftBlocks(block.blocks, depth + 1);
        if (inner === null) return null;
        blocks.push({ type: "quote", blocks: inner });
        break;
      }
      case "rule":
        blocks.push({ type: "rule" });
        break;
      case "code":
        if (typeof block.text !== "string") return null;
        blocks.push({ type: "code", text: block.text });
        break;
      default:
        return null;
    }
  }
  return blocks;
}
