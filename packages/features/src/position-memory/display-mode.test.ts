import { describe, expect, it } from "vitest";

import { parseDisplayMode } from "./display-mode";

describe("parseDisplayMode", () => {
  it("reads text as text and anything else as the board", () => {
    expect(parseDisplayMode("text")).toBe("text");
    expect(parseDisplayMode("board")).toBe("board");
    expect(parseDisplayMode(undefined)).toBe("board");
    expect(parseDisplayMode("list")).toBe("board");
  });
});
