import { describe, expect, it } from "vitest";

import {
  HOLE_PADDING,
  SHEET_CHROME_ALLOWANCE,
  holeCornerRadius,
  holeFor,
  obscuredHeight,
  sameRect,
  scrimPath,
  type Rect,
} from "../geometry";

const WINDOW = { width: 400, height: 800 };
const STAGE: Rect = { x: 0, y: 100, width: 400, height: 700 };

function hole(target: Rect, obscured = 300) {
  return holeFor({
    target,
    stage: STAGE,
    windowWidth: WINDOW.width,
    windowHeight: WINDOW.height,
    obscured,
  });
}

describe("obscuredHeight", () => {
  it("covers the sheet's content, the bottom inset and the OS's chrome", () => {
    expect(obscuredHeight(300, 34)).toBe(300 + 34 + SHEET_CHROME_ALLOWANCE);
  });
});

describe("holeFor", () => {
  it("grows the target by the padding on every side", () => {
    expect(hole({ x: 20, y: 400, width: 100, height: 48 })).toEqual({
      x: 20 - HOLE_PADDING,
      y: 400 - HOLE_PADDING,
      width: 100 + HOLE_PADDING * 2,
      height: 48 + HOLE_PADDING * 2,
    });
  });

  it("clips the hole's left and right edges to the window", () => {
    expect(hole({ x: 0, y: 400, width: 400, height: 48 })).toEqual({
      x: 0,
      y: 400 - HOLE_PADDING,
      width: 400,
      height: 48 + HOLE_PADDING * 2,
    });
  });

  it("returns a hole for a target resting right on the sheet's top edge", () => {
    expect(hole({ x: 20, y: 452, width: 100, height: 48 })).not.toBeNull();
  });

  it("tolerates a point of rounding at the band's edges", () => {
    expect(hole({ x: 20, y: 452.8, width: 100, height: 48 })).not.toBeNull();
    expect(hole({ x: 20, y: 99.2, width: 100, height: 48 })).not.toBeNull();
  });

  it("returns no hole when the target reaches under the sheet", () => {
    expect(hole({ x: 20, y: 460, width: 100, height: 48 })).toBeNull();
  });

  it("returns no hole when the sheet leaves no room above it for the target", () => {
    expect(hole({ x: 20, y: 400, width: 100, height: 48 }, 700)).toBeNull();
  });

  it("returns no hole when the target sits above the top of its screen", () => {
    expect(hole({ x: 20, y: 90, width: 100, height: 48 })).toBeNull();
  });

  it("returns a hole for a header button above the screen when it is marked aboveStage", () => {
    const button = { x: 340, y: 50, width: 44, height: 44 };
    expect(hole(button)).toBeNull();
    expect(
      holeFor({
        target: button,
        stage: STAGE,
        windowWidth: WINDOW.width,
        windowHeight: WINDOW.height,
        obscured: 300,
        aboveStage: true,
      }),
    ).not.toBeNull();
  });

  it("returns no hole for a target that has no size yet", () => {
    expect(hole({ x: 20, y: 400, width: 0, height: 48 })).toBeNull();
    expect(hole({ x: 20, y: 400, width: 100, height: 0 })).toBeNull();
  });

  it("returns no hole for a target entirely off the side of the window", () => {
    expect(hole({ x: 500, y: 400, width: 100, height: 48 })).toBeNull();
  });
});

describe("holeCornerRadius", () => {
  it("keeps the radius on a hole large enough for it", () => {
    expect(holeCornerRadius({ x: 0, y: 0, width: 100, height: 60 }, 12)).toBe(
      12,
    );
  });

  it("caps the radius at half the hole's shorter side", () => {
    expect(holeCornerRadius({ x: 0, y: 0, width: 100, height: 10 }, 12)).toBe(
      5,
    );
  });
});

describe("scrimPath", () => {
  it("draws the whole window first, then the hole", () => {
    const d = scrimPath(WINDOW, { x: 10, y: 20, width: 100, height: 60 }, 12);
    expect(d.startsWith("M0 0H400V800H0Z")).toBe(true);
    expect(d).toContain("M22 20");
    expect(d).toContain("A12 12 0 0 1 110 32");
  });

  it("caps the corner radius at half the hole's shorter side", () => {
    const d = scrimPath(WINDOW, { x: 0, y: 0, width: 100, height: 10 }, 12);
    expect(d).toContain("A5 5 ");
    expect(d).not.toContain("A12");
  });

  it("closes both the window and the hole as separate subpaths", () => {
    const d = scrimPath(WINDOW, { x: 10, y: 20, width: 100, height: 60 }, 12);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
  });
});

describe("sameRect", () => {
  const a: Rect = { x: 10, y: 20, width: 100, height: 40 };

  it("treats a sub-point difference as the same rectangle", () => {
    expect(sameRect(a, { x: 10.4, y: 19.6, width: 100.5, height: 40 })).toBe(
      true,
    );
  });

  it("treats a rectangle that moved as a different one", () => {
    expect(sameRect(a, { ...a, y: 21 })).toBe(false);
    expect(sameRect(a, { ...a, height: 41 })).toBe(false);
  });

  it("takes a custom tolerance", () => {
    expect(sameRect(a, { ...a, x: 12 }, 2)).toBe(true);
  });
});
