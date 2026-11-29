import { describe, expect, it } from "vitest";

import { rankUpHeadline } from "./rank-up";

describe("rankUpHeadline", () => {
  it("is undefined when nothing was granted", () => {
    expect(rankUpHeadline([])).toBeUndefined();
  });

  it("names the one rank granted", () => {
    expect(rankUpHeadline(["5kyu"])).toBe("5kyu");
  });

  it("names the highest of several ranks granted at once", () => {
    expect(rankUpHeadline(["4kyu", "3kyu"])).toBe("3kyu");
    expect(rankUpHeadline(["1dan", "1kyu"])).toBe("1dan");
  });

  it("leaves out slugs the app does not know and the unranked state", () => {
    expect(rankUpHeadline(["mukyu", "9dan"])).toBeUndefined();
    expect(rankUpHeadline(["9dan", "2kyu"])).toBe("2kyu");
  });
});
