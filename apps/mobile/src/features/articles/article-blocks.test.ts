import { describe, expect, it } from "vitest";

import { readArticleBlocks } from "./article-blocks";

const text = (value: string) => ({ type: "text", text: value });
const paragraph = (...inline: unknown[]) => ({ type: "paragraph", inline });
const editorial = { member: false };
const member = { member: true };

describe("readArticleBlocks", () => {
  it("reads every kind of block the server sends", () => {
    const blocks = [
      { type: "heading", level: 2, inline: [text("Title")] },
      paragraph(
        text("a"),
        { type: "bold", children: [text("b")] },
        { type: "italic", children: [text("c")] },
        { type: "strike", children: [text("d")] },
        { type: "code", text: "Nf3" },
        { type: "link", href: "/articles/x", children: [text("e")] },
      ),
      {
        type: "list",
        ordered: true,
        start: 2,
        items: [{ inline: [text("one")], children: [paragraph(text("more"))] }],
      },
      { type: "quote", blocks: [paragraph(text("quoted"))] },
      { type: "rule" },
      { type: "code", text: "1. e4" },
      { type: "image", alt: "A board", src: "https://cdn.example/a.png" },
      {
        type: "embed",
        provider: "youtube",
        url: "https://www.youtube.com/watch?v=x",
      },
      { type: "omitted", kind: "image" },
    ];

    expect(readArticleBlocks(blocks, editorial)).toEqual(blocks);
  });

  it("skips a block of a kind it does not know and keeps the ones around it", () => {
    expect(
      readArticleBlocks(
        [
          paragraph(text("before")),
          { type: "chessBoard", fen: "8/8/8/8/8/8/8/8 w - - 0 1" },
          { type: "callout", blocks: [paragraph(text("inside"))] },
          paragraph(text("after")),
        ],
        editorial,
      ),
    ).toEqual([paragraph(text("before")), paragraph(text("after"))]);
  });

  it("skips an inline node of a kind it does not know and keeps the text around it", () => {
    expect(
      readArticleBlocks(
        [paragraph(text("a"), { type: "mention", userId: "u1" }, text("b"))],
        editorial,
      ),
    ).toEqual([paragraph(text("a"), text("b"))]);
  });

  it.each([null, undefined, "blocks", 7, {}, { type: "paragraph" }])(
    "reads %j as an empty body",
    (value) => {
      expect(readArticleBlocks(value, editorial)).toEqual([]);
    },
  );

  it("drops what lacks a field its kind needs and repairs what it can", () => {
    expect(
      readArticleBlocks(
        [
          null,
          "stray",
          { type: "code" },
          { type: "image", alt: "no source" },
          { type: "embed", provider: "vimeo", url: "https://vimeo.com/1" },
          { type: "embed", provider: "youtube", url: "javascript:alert(1)" },
          { type: "omitted", kind: "table" },
          { type: "heading", level: "big", inline: "x" },
          {
            type: "list",
            ordered: "yes",
            start: 1.5,
            items: [null, { inline: 5 }],
          },
          paragraph(
            null,
            { type: "text", text: 5 },
            { type: "bold", children: "x" },
          ),
          { type: "quote", blocks: null },
        ],
        editorial,
      ),
    ).toEqual([
      { type: "heading", level: 2, inline: [] },
      {
        type: "list",
        ordered: false,
        start: 1,
        items: [{ inline: [], children: [] }],
      },
      paragraph({ type: "bold", children: [] }),
      { type: "quote", blocks: [] },
    ]);
  });

  it("draws a link without an address as its words", () => {
    expect(
      readArticleBlocks(
        [paragraph({ type: "link", children: [text("words")] })],
        editorial,
      ),
    ).toEqual([paragraph(text("words"))]);
  });

  it("stops following a tree nested deeper than the server sends", () => {
    let block: unknown = paragraph(text("bottom"));
    for (let i = 0; i < 60; i += 1) block = { type: "quote", blocks: [block] };

    expect(JSON.stringify(readArticleBlocks([block], editorial))).not.toContain(
      "bottom",
    );
  });

  describe("for a member article", () => {
    it("shows no image and no embed even if the server sent one, and says so", () => {
      expect(
        readArticleBlocks(
          [
            { type: "image", alt: "", src: "https://storage.example/a.png" },
            {
              type: "embed",
              provider: "youtube",
              url: "https://www.youtube.com/watch?v=x",
            },
            { type: "omitted", kind: "embed" },
          ],
          member,
        ),
      ).toEqual([
        { type: "omitted", kind: "image" },
        { type: "omitted", kind: "embed" },
        { type: "omitted", kind: "embed" },
      ]);
    });

    it("draws a link as its words, wherever it is nested", () => {
      const blocks = readArticleBlocks(
        [
          paragraph({
            type: "bold",
            children: [
              {
                type: "link",
                href: "https://spam.example",
                children: [text("my site")],
              },
            ],
          }),
          {
            type: "list",
            ordered: false,
            start: 1,
            items: [
              {
                inline: [
                  {
                    type: "link",
                    href: "/articles/x",
                    children: [text("item")],
                  },
                ],
                children: [],
              },
            ],
          },
        ],
        member,
      );

      expect(blocks).toEqual([
        paragraph({ type: "bold", children: [text("my site")] }),
        {
          type: "list",
          ordered: false,
          start: 1,
          items: [{ inline: [text("item")], children: [] }],
        },
      ]);
      expect(JSON.stringify(blocks)).not.toContain("href");
    });
  });
});
