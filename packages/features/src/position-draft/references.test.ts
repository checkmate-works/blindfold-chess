import { describe, expect, it } from "vitest";

import { countDroppedTags } from "./references";

describe("countDroppedTags", () => {
  it("counts themes and chunks together", () => {
    expect(
      countDroppedTags({ droppedThemeIds: ["t1"], droppedChunkIds: [] }),
    ).toBe(1);
    expect(
      countDroppedTags({
        droppedThemeIds: ["t1"],
        droppedChunkIds: ["c1", "c2"],
      }),
    ).toBe(3);
  });

  it("is zero when nothing was dropped", () => {
    expect(countDroppedTags({ droppedThemeIds: [], droppedChunkIds: [] })).toBe(
      0,
    );
  });
});
