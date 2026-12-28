import { describe, expect, it } from "vitest";

import {
  firstLayoutMaxWidth,
  measuredSheetWidth,
  sheetPlacement,
} from "./sheet-frame";

describe("measuredSheetWidth", () => {
  it("throws away the zero width iOS reports before the sheet is laid out", () => {
    expect(measuredSheetWidth(0, 1180)).toBeNull();
  });

  it("throws away the unconstrained width Android reports before the sheet is laid out", () => {
    expect(measuredSheetWidth(2400, 1280)).toBeNull();
  });

  it("takes the width of a sheet narrower than the window", () => {
    expect(measuredSheetWidth(580, 820)).toBe(580);
  });

  it("takes a sheet a rounding wider than the window as the window's width", () => {
    expect(measuredSheetWidth(411.43, 411.42857)).toBe(411.42857);
  });
});

describe("firstLayoutMaxWidth", () => {
  it.each([402, 411.42857, 820])(
    "caps the first layout in a %ipt window at a width not taken for the sheet's",
    (windowWidth) => {
      const cap = firstLayoutMaxWidth(windowWidth);
      expect(cap).toBeGreaterThan(windowWidth);
      expect(measuredSheetWidth(cap, windowWidth)).toBeNull();
    },
  );
});

describe("sheetPlacement", () => {
  it.each([
    [580, 820],
    [580, 1180],
  ])(
    "takes an iOS sheet %ipt wide in a %ipt window for the centred form card",
    (sheetWidth, windowWidth) => {
      expect(sheetPlacement({ os: "ios", sheetWidth, windowWidth })).toBe(
        "centred",
      );
    },
  );

  it.each([
    [386, 402],
    [644, 660],
  ])(
    "takes an iOS sheet %ipt wide in a %ipt window for the floating sheet on the bottom edge",
    (sheetWidth, windowWidth) => {
      expect(sheetPlacement({ os: "ios", sheetWidth, windowWidth })).toBe(
        "bottom",
      );
    },
  );

  it("keeps an Android tablet's half-width sheet on the bottom edge", () => {
    expect(
      sheetPlacement({ os: "android", sheetWidth: 640, windowWidth: 1280 }),
    ).toBe("bottom");
  });

  it("takes a sheet not measured yet for one on the bottom edge", () => {
    expect(
      sheetPlacement({ os: "ios", sheetWidth: 0, windowWidth: 1180 }),
    ).toBe("bottom");
  });
});
