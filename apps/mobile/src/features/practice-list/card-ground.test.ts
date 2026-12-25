import { describe, expect, it } from "vitest";
import { boardThemeColors } from "@blindfold-chess/ui";

import { cardGround, mixHex } from "./card-ground";

describe("mixHex", () => {
  it("keeps the first colour at 0 and gives the second at 1", () => {
    expect(mixHex("#102030", "#ffffff", 0)).toBe("#102030");
    expect(mixHex("#102030", "#ffffff", 1)).toBe("#ffffff");
  });

  it("mixes each channel and pads single digits", () => {
    expect(mixHex("#000000", "#101010", 0.5)).toBe("#080808");
  });
});

describe("cardGround", () => {
  const lichess = boardThemeColors.lichess;
  const lightness = (hex: string) =>
    [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);

  it("lays the light scheme's example on a pale wash of the board's light square", () => {
    expect(cardGround(lichess, false, "#ffffff")).toBe(
      mixHex("#ffffff", lichess.light, 0.4),
    );
  });

  it("keeps the light band paler than the board's light squares on every theme", () => {
    for (const board of Object.values(boardThemeColors)) {
      expect(lightness(cardGround(board, false, "#ffffff"))).toBeGreaterThan(
        lightness(board.light),
      );
    }
  });

  it("lays the dark scheme's example on a deep shade of the dark square, whatever the card's hue", () => {
    const shade = mixHex("#000000", lichess.dark, 0.35);
    expect(cardGround(lichess, true, "#131c2e")).toBe(shade);
    expect(cardGround(lichess, true, "#1c1917")).toBe(shade);
  });
});
