import { describe, expect, it } from "vitest";

import { appendUnlisted } from "./append-unlisted";

const slug = (item: { slug: string }) => item.slug;

describe("appendUnlisted", () => {
  it("puts the next page after what is listed", () => {
    expect(appendUnlisted([{ slug: "a" }], [{ slug: "b" }], slug)).toEqual([
      { slug: "a" },
      { slug: "b" },
    ]);
  });

  it("leaves out an item already listed, keeping the listed one", () => {
    const listed = [{ slug: "a", n: 1 }];
    expect(
      appendUnlisted(
        listed,
        [
          { slug: "a", n: 2 },
          { slug: "b", n: 2 },
        ],
        slug,
      ),
    ).toEqual([
      { slug: "a", n: 1 },
      { slug: "b", n: 2 },
    ]);
  });
});
