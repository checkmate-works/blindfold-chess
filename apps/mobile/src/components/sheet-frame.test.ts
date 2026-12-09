import { describe, expect, it } from "vitest";

import { sheetPlacement } from "./sheet-frame";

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
