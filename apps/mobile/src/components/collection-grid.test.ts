import { describe, expect, it, vi } from "vitest";

import { collectionColumns, collectionRows } from "./CollectionGrid";

vi.mock("react-native", () => ({
  StyleSheet: { create: <T>(styles: T) => styles },
  View: "View",
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
}));

describe("collectionColumns", () => {
  it("is one column in a compact window and two in a regular one", () => {
    expect(collectionColumns("compact")).toBe(1);
    expect(collectionColumns("regular")).toBe(2);
  });
});

describe("collectionRows", () => {
  it("fills rows in reading order", () => {
    expect(collectionRows(["a", "b", "c", "d"], 2)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("leaves a short last row when the items do not fill it", () => {
    expect(collectionRows(["a", "b", "c"], 2)).toEqual([["a", "b"], ["c"]]);
  });

  it("is one item per row in a single column", () => {
    expect(collectionRows(["a", "b"], 1)).toEqual([["a"], ["b"]]);
  });

  it("is empty for no items", () => {
    expect(collectionRows([], 2)).toEqual([]);
  });
});
