import { describe, expect, it } from "vitest";

import { guidePageHref, guideStartPage } from "../reading-progress";

describe("guidePageHref", () => {
  it("names the page only past the first", () => {
    expect(guidePageHref("3kyu", 1)).toBe("/dojo/guides/3kyu");
    expect(guidePageHref("3kyu", 4)).toBe("/dojo/guides/3kyu?page=4");
  });
});

describe("guideStartPage", () => {
  it("opens the page the param names", () => {
    expect(guideStartPage("1", 5)).toBe(1);
    expect(guideStartPage("5", 5)).toBe(5);
  });

  it("opens the first page for anything else", () => {
    for (const param of [undefined, "", "0", "6", "-1", "2.5", "two", " 2"]) {
      expect(guideStartPage(param, 5)).toBe(1);
    }
    expect(guideStartPage(["2", "3"], 5)).toBe(1);
  });
});
