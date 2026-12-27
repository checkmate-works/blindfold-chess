import { describe, expect, it } from "vitest";

import { toggleArrow, toggleCircle } from "./toggle";
import type { BoardAnnotations } from "./types";

const EMPTY: BoardAnnotations = { arrows: [], circles: [] };

describe("toggleArrow", () => {
  it("adds a new arrow when none exists for the slot", () => {
    const result = toggleArrow(EMPTY, "e2", "e4", "green");
    expect(result.arrows).toEqual([{ from: "e2", to: "e4", color: "green" }]);
  });

  it("removes the arrow when the same color is toggled", () => {
    const start: BoardAnnotations = {
      arrows: [{ from: "e2", to: "e4", color: "green" }],
      circles: [],
    };
    const result = toggleArrow(start, "e2", "e4", "green");
    expect(result.arrows).toEqual([]);
  });

  it("replaces the color when a different color is applied to the same slot", () => {
    const start: BoardAnnotations = {
      arrows: [{ from: "e2", to: "e4", color: "green" }],
      circles: [],
    };
    const result = toggleArrow(start, "e2", "e4", "red");
    expect(result.arrows).toEqual([{ from: "e2", to: "e4", color: "red" }]);
  });

  it("leaves circles untouched", () => {
    const start: BoardAnnotations = {
      arrows: [],
      circles: [{ square: "d5", color: "yellow" }],
    };
    const result = toggleArrow(start, "e2", "e4", "green");
    expect(result.circles).toEqual([{ square: "d5", color: "yellow" }]);
  });
});

describe("toggleCircle", () => {
  it("adds a new circle when none exists for the square", () => {
    const result = toggleCircle(EMPTY, "d5", "yellow");
    expect(result.circles).toEqual([{ square: "d5", color: "yellow" }]);
  });

  it("removes the circle when the same color is toggled", () => {
    const start: BoardAnnotations = {
      arrows: [],
      circles: [{ square: "d5", color: "yellow" }],
    };
    const result = toggleCircle(start, "d5", "yellow");
    expect(result.circles).toEqual([]);
  });

  it("replaces the color when a different color is applied to the same square", () => {
    const start: BoardAnnotations = {
      arrows: [],
      circles: [{ square: "d5", color: "yellow" }],
    };
    const result = toggleCircle(start, "d5", "green");
    expect(result.circles).toEqual([{ square: "d5", color: "green" }]);
  });
});
