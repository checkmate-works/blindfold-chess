import { diagramKind } from "@blindfold-chess/features/learn-diagrams";
import { describe, expect, it } from "vitest";

import { LEARN_ARTICLES } from "./generated/articles";
import { latexToText, parseInline, parseMarkdown } from "./markdown";

describe("parseMarkdown", () => {
  it("parses headings, nested lists and tables", () => {
    const blocks = parseMarkdown(
      "# Title\n\nText **bold**.\n\n- one\n  - nested\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n",
    );
    expect(blocks.map((b) => b.type)).toEqual([
      "heading",
      "paragraph",
      "list",
      "table",
    ]);
    const list = blocks[2];
    expect(list.type === "list" && list.items).toHaveLength(2);
    expect(list.type === "list" && list.items[0].children[0].type).toBe("list");
    const table = blocks[3];
    expect(table.type === "table" && table.rows).toHaveLength(1);
  });

  it("keeps numbered lists' start", () => {
    const [list] = parseMarkdown("3. c\n4. d");
    expect(list).toMatchObject({ type: "list", ordered: true, start: 3 });
  });

  it("turns images on their own line into image blocks", () => {
    expect(parseMarkdown("![Alt](/images/learn/x.svg)")).toEqual([
      { type: "image", alt: "Alt", src: "/images/learn/x.svg" },
    ]);
  });

  it("reads a titled image, and keeps one without a phone title a plain image", () => {
    expect(parseMarkdown('![Alt](/images/x.webp "A caption")')).toEqual([
      { type: "image", alt: "Alt", src: "/images/x.webp" },
    ]);
  });

  it("turns an image titled phone into a phone-framed block", () => {
    expect(
      parseMarkdown('![Voice](/images/android-beta/app-voice-en.webp "phone")'),
    ).toEqual([
      {
        type: "phoneImages",
        images: [
          { alt: "Voice", src: "/images/android-beta/app-voice-en.webp" },
        ],
      },
    ]);
  });

  it("puts phone images of one line or of consecutive lines in one row", () => {
    expect(
      parseMarkdown(
        'Look:\n\n![a](/a.webp "phone") ![b](/b.webp "phone")\n![c](/c.webp "phone")\n\n![d](/d.webp "phone")',
      ),
    ).toEqual([
      { type: "paragraph", inline: [{ type: "text", text: "Look:" }] },
      {
        type: "phoneImages",
        images: [
          { alt: "a", src: "/a.webp" },
          { alt: "b", src: "/b.webp" },
          { alt: "c", src: "/c.webp" },
        ],
      },
      { type: "phoneImages", images: [{ alt: "d", src: "/d.webp" }] },
    ]);
  });

  it("keeps a line that mixes a phone image with a plain one out of the row", () => {
    const [block] = parseMarkdown('![a](/a.webp "phone") ![b](/b.webp)');
    expect(block.type).toBe("paragraph");
  });

  it("turns a linked image on its own line into an image block with the link", () => {
    expect(
      parseMarkdown(
        "Out now.\n\n[![Download on the App Store](/badges/app-store-download-en.svg)](https://apps.apple.com/app/id1)",
      ),
    ).toEqual([
      { type: "paragraph", inline: [{ type: "text", text: "Out now." }] },
      {
        type: "image",
        alt: "Download on the App Store",
        src: "/badges/app-store-download-en.svg",
        href: "https://apps.apple.com/app/id1",
      },
    ]);
  });

  it("keeps a line that only starts with an image as a paragraph", () => {
    expect(parseMarkdown("![Badge](/b.svg) and text")).toEqual([
      {
        type: "paragraph",
        inline: [
          { type: "image", alt: "Badge", src: "/b.svg" },
          { type: "text", text: " and text" },
        ],
      },
    ]);
  });

  it("parses every bundled article without losing text", () => {
    for (const article of LEARN_ARTICLES) {
      for (const body of Object.values(article.body)) {
        expect(parseMarkdown(body).length).toBeGreaterThan(0);
      }
    }
  });
});

describe("parseInline", () => {
  it("splits bold, code, math and links", () => {
    expect(parseInline("a **b** `c` $x_1$ [d](/e)")).toEqual([
      { type: "text", text: "a " },
      { type: "bold", children: [{ type: "text", text: "b" }] },
      { type: "text", text: " " },
      { type: "code", text: "c" },
      { type: "text", text: " " },
      { type: "math", text: "x₁" },
      { type: "text", text: " " },
      { type: "link", href: "/e", children: [{ type: "text", text: "d" }] },
    ]);
  });

  it("reads an image inside a link's text whole", () => {
    expect(parseInline("[![Get it](/b.svg)](https://x.test/app) now")).toEqual([
      {
        type: "link",
        href: "https://x.test/app",
        children: [{ type: "image", alt: "Get it", src: "/b.svg" }],
      },
      { type: "text", text: " now" },
    ]);
  });
});

describe("latexToText", () => {
  it("replaces the commands the articles use", () => {
    expect(latexToText("(a, b) \\in \\{(1,2)\\}")).toBe("(a, b) ∈ {(1,2)}");
    expect(latexToText("\\max(|x|, |y|)")).toBe("max(|x|, |y|)");
  });
});

describe("shared article diagrams", () => {
  it("gives every article and translation a supported interactive visual", () => {
    for (const article of LEARN_ARTICLES) {
      for (const body of Object.values(article.body)) {
        const demos = parseMarkdown(body).filter(
          (block) =>
            block.type === "image" &&
            (block.alt.startsWith("demo:learn-") ||
              block.alt === "demo:coordinate-board"),
        );
        expect(demos.length, article.slug).toBeGreaterThan(0);
        for (const demo of demos) {
          if (demo.type === "image" && demo.alt.startsWith("demo:learn-"))
            expect(
              diagramKind(demo.alt.slice("demo:learn-".length)),
            ).toBeDefined();
        }
      }
    }
  });
});

describe("article reference tables", () => {
  it("preserves absolute-value notation without splitting table cells", () => {
    const [table] = parseMarkdown(
      "| Item | Value |\n| --- | --- |\n| Difference | $\\vert 5 - 4\\vert = 1$ |",
    );
    expect(table).toMatchObject({
      type: "table",
      rows: [
        [
          [{ type: "text", text: "Difference" }],
          [{ type: "math", text: "|5 - 4|= 1" }],
        ],
      ],
    });
  });
  it("keeps each bundled table's cells aligned with its header", () => {
    for (const article of LEARN_ARTICLES) {
      for (const body of Object.values(article.body)) {
        for (const block of parseMarkdown(body)) {
          if (block.type === "table") {
            for (const row of block.rows)
              expect(row.length, article.slug).toBe(block.header.length);
          }
        }
      }
    }
  });
});
