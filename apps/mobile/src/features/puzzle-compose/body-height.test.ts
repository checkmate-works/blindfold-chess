import { describe, expect, it } from "vitest";

import { settleBodyHeight } from "./body-height";

/** An iPhone 18 Pro: 874 high, 62 of status bar, 44 for the lowest header. */
const CEILING = 874 - 62 - 44;

describe("settleBodyHeight", () => {
  it("leaves out the first layout, which has no header taken off yet", () => {
    const first = settleBodyHeight(null, 874, CEILING);
    expect(first).toBeNull();
    expect(settleBodyHeight(first, 758, CEILING)).toBe(758);
  });

  it("keeps the height the keyboard takes away", () => {
    expect(settleBodyHeight(758, 420, CEILING)).toBe(758);
  });

  it("takes the full height when the first one was under the keyboard", () => {
    expect(settleBodyHeight(420, 758, CEILING)).toBe(758);
  });
});
