import { describe, expect, it } from "vitest";

import {
  type DraftBlock,
  type DraftInline,
  articleMarkdownOf,
  parseArticleMarkdown,
  readDraftBlocks,
  sameArticleBlocks,
} from "./article-markdown";

const text = (value: string): DraftInline => ({ type: "text", text: value });
const paragraph = (...inline: DraftInline[]): DraftBlock => ({
  type: "paragraph",
  inline,
});

describe("parseArticleMarkdown", () => {
  it("reads headings at the two levels the web's editor offers a member", () => {
    expect(
      parseArticleMarkdown("# One\n## Two\n### Three\n##### Five"),
    ).toEqual([
      { type: "heading", level: 2, inline: [text("One")] },
      { type: "heading", level: 2, inline: [text("Two")] },
      { type: "heading", level: 3, inline: [text("Three")] },
      { type: "heading", level: 3, inline: [text("Five")] },
    ]);
  });

  it("keeps a line break inside a paragraph and starts a new one at a blank line", () => {
    expect(parseArticleMarkdown("first\nsecond\n\nthird")).toEqual([
      paragraph(text("first\nsecond")),
      paragraph(text("third")),
    ]);
  });

  it("reads the marks of a line, nested", () => {
    expect(
      parseArticleMarkdown(
        "**bold *both*** *italic* ~~gone~~ `Nf3` [site](https://example.com)",
      ),
    ).toEqual([
      paragraph(
        {
          type: "bold",
          children: [
            text("bold "),
            { type: "italic", children: [text("both")] },
          ],
        },
        text(" "),
        { type: "italic", children: [text("italic")] },
        text(" "),
        { type: "strike", children: [text("gone")] },
        text(" "),
        { type: "code", text: "Nf3" },
        text(" "),
        { type: "link", href: "https://example.com", children: [text("site")] },
      ),
    ]);
  });

  it.each([
    ["a mark that is never closed", "**bold and *italic", "**bold and *italic"],
    ["a product", "2 * 3 * 4", "2 * 3 * 4"],
    ["brackets without an address", "[note] (later)", "[note] (later)"],
    [
      "a mark after a backslash",
      String.raw`\*not italic\* \[x\](y)`,
      "*not italic* [x](y)",
    ],
    [
      "an image, which the editor does not have",
      "![alt](https://example.com/a.png)",
      null,
    ],
  ])("leaves %s as text", (_label, source, expected) => {
    const [block] = parseArticleMarkdown(source);
    if (expected === null) {
      // The words stay a link at most; nothing becomes an image.
      expect(JSON.stringify(block)).not.toContain('"image"');
      return;
    }
    expect(block).toEqual(paragraph(text(expected)));
  });

  it("reads nested lists, an item's second line and a paragraph under an item", () => {
    const source = [
      "- one",
      "  still one",
      "  1. nested",
      "  2. nested too",
      "- two",
      "",
      "  under two",
      "",
      "3. three",
      "4. four",
    ].join("\n");

    expect(parseArticleMarkdown(source)).toEqual([
      {
        type: "list",
        ordered: false,
        start: 1,
        items: [
          {
            inline: [text("one\nstill one")],
            children: [
              {
                type: "list",
                ordered: true,
                start: 1,
                items: [
                  { inline: [text("nested")], children: [] },
                  { inline: [text("nested too")], children: [] },
                ],
              },
            ],
          },
          { inline: [text("two")], children: [paragraph(text("under two"))] },
        ],
      },
      {
        type: "list",
        ordered: true,
        start: 3,
        items: [
          { inline: [text("three")], children: [] },
          { inline: [text("four")], children: [] },
        ],
      },
    ]);
  });

  it("reads a quote, a rule and fenced code, whose marks stay text", () => {
    expect(
      parseArticleMarkdown(
        "> quoted\n> - item\n\n---\n\n```\n**e4** e5\n\nNf3\n```",
      ),
    ).toEqual([
      {
        type: "quote",
        blocks: [
          paragraph(text("quoted")),
          {
            type: "list",
            ordered: false,
            start: 1,
            items: [{ inline: [text("item")], children: [] }],
          },
        ],
      },
      { type: "rule" },
      { type: "code", text: "**e4** e5\n\nNf3" },
    ]);
  });

  it("reads a line that is only a backslash as an empty paragraph", () => {
    expect(parseArticleMarkdown("a\n\n\\\n\nb")).toEqual([
      paragraph(text("a")),
      paragraph(),
      paragraph(text("b")),
    ]);
  });

  it("reads a long run of unclosed marks without hanging", () => {
    const started = Date.now();

    expect(() => parseArticleMarkdown("**[~~*".repeat(2000))).not.toThrow();
    expect(parseArticleMarkdown("[".repeat(20000))).toEqual([
      paragraph(text("[".repeat(20000))),
    ]);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("reads quotes nested past the limit as text instead of recursing", () => {
    expect(() => parseArticleMarkdown(`${">".repeat(500)} deep`)).not.toThrow();
  });
});

describe("articleMarkdownOf", () => {
  const BLOCKS: DraftBlock[] = [
    { type: "heading", level: 2, inline: [text("Opening *notes*")] },
    paragraph(
      text("Plain "),
      { type: "bold", children: [text("bold")] },
      // The server sends each stretch of text wrapped on its own.
      {
        type: "bold",
        children: [{ type: "italic", children: [text("both")] }],
      },
      { type: "italic", children: [text("lean")] },
      { type: "strike", children: [text("gone")] },
      { type: "code", text: "a*b" },
      {
        type: "link",
        href: "https://example.com/a",
        children: [text("a [link]")],
      },
      text("\n"),
      text(
        "- not a list\n# not a heading\n1. not numbered\n> not a quote\n---\n\\",
      ),
    ),
    {
      type: "list",
      ordered: false,
      start: 1,
      items: [
        { inline: [text("one\nmore of one")], children: [] },
        {
          inline: [text("two")],
          children: [
            paragraph(text("under two")),
            {
              type: "list",
              ordered: true,
              start: 9,
              items: [
                { inline: [text("nine")], children: [] },
                {
                  inline: [text("ten")],
                  children: [{ type: "code", text: "x" }],
                },
              ],
            },
          ],
        },
        { inline: [], children: [] },
      ],
    },
    {
      type: "quote",
      blocks: [
        paragraph(text("quoted")),
        { type: "quote", blocks: [paragraph(text("twice"))] },
      ],
    },
    { type: "rule" },
    { type: "code", text: "e4 e5\n\n  Nf3" },
    paragraph(),
    { type: "heading", level: 3, inline: [] },
    paragraph(text(String.raw`C:\games and ~~ and ** and \*`)),
  ];

  it("writes text that reads back as the same article", () => {
    const source = articleMarkdownOf(BLOCKS);

    expect(source).not.toBeNull();
    expect(sameArticleBlocks(parseArticleMarkdown(source ?? ""), BLOCKS)).toBe(
      true,
    );
  });

  it("writes what an author would type", () => {
    expect(
      articleMarkdownOf([
        { type: "heading", level: 2, inline: [text("Title")] },
        paragraph(text("One "), { type: "bold", children: [text("two")] }),
        {
          type: "list",
          ordered: true,
          start: 1,
          items: [
            { inline: [text("a")], children: [] },
            { inline: [text("b")], children: [] },
          ],
        },
      ]),
    ).toBe("## Title\n\nOne **two**\n\n1. a\n2. b");
  });

  it("writes an empty article as empty text", () => {
    expect(articleMarkdownOf([])).toBe("");
  });

  it.each<[string, DraftBlock[]]>([
    [
      "two lists in a row",
      [
        {
          type: "list",
          ordered: false,
          start: 1,
          items: [{ inline: [text("a")], children: [] }],
        },
        {
          type: "list",
          ordered: false,
          start: 1,
          items: [{ inline: [text("b")], children: [] }],
        },
      ],
    ],
    [
      "an italic that starts with a space",
      [paragraph({ type: "italic", children: [text(" a")] })],
    ],
    ["code that holds a backtick", [paragraph({ type: "code", text: "a`b" })]],
    ["two line breaks in a row", [paragraph(text("a\n\nb"))]],
    [
      "a link whose address has a space",
      [paragraph({ type: "link", href: "https://a b", children: [text("x")] })],
    ],
    ["code that holds a fence", [{ type: "code", text: "a\n```\nb" }]],
  ])(
    "answers null for %s, which the text cannot say back",
    (_label, blocks) => {
      expect(articleMarkdownOf(blocks)).toBeNull();
    },
  );
});

describe("readDraftBlocks", () => {
  it("reads the blocks the editor writes", () => {
    const blocks = parseArticleMarkdown(
      "## T\n\n- a\n  1. b\n\n> q\n\n---\n\n```\nc\n```\n\n**x** [y](https://z)",
    );

    expect(readDraftBlocks(JSON.parse(JSON.stringify(blocks)))).toEqual(blocks);
  });

  it.each([
    [
      "an image",
      [{ type: "image", alt: "", src: "https://example.com/a.png" }],
    ],
    ["a notice of something left out", [{ type: "omitted", kind: "image" }]],
    ["a kind this build does not know", [{ type: "callout", blocks: [] }]],
    ["a heading of another level", [{ type: "heading", level: 4, inline: [] }]],
    [
      "an inline kind this build does not know",
      [{ type: "paragraph", inline: [{ type: "mention", id: "u1" }] }],
    ],
    [
      "an unknown kind inside a quote",
      [{ type: "quote", blocks: [{ type: "table" }] }],
    ],
    ["something that is not a list", { type: "paragraph" }],
  ])("answers null for %s, so that a save cannot drop it", (_label, value) => {
    expect(readDraftBlocks(value)).toBeNull();
  });

  it("leaves a list item's and a heading's first words as written, and guards a paragraph's", () => {
    for (const source of [
      "- 6. Bg5\n- # not a heading",
      "## 1. e4",
      "6\\. Bg5",
    ]) {
      expect(articleMarkdownOf(parseArticleMarkdown(source))).toBe(source);
    }
  });
});
