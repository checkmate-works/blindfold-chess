import { describe, expect, it } from "vitest";

import { darkColors } from "./colors";

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio between two `#rrggbb` colours (1 to 21). */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("dark mode's surfaces", () => {
  it("get lighter from the page to a card to a fill on the card", () => {
    // The other way round, a card sinks into the page like a hole.
    expect(luminance(darkColors.card)).toBeGreaterThan(
      luminance(darkColors.background),
    );
    for (const fill of ["secondary", "muted", "accent"] as const) {
      expect(luminance(darkColors[fill])).toBeGreaterThan(
        luminance(darkColors.card),
      );
    }
  });

  it("keep a border a quiet line on a card (under 2:1)", () => {
    expect(contrast(darkColors.border, darkColors.card)).toBeLessThan(2);
  });
});

describe("dark mode's text (4.5:1, WCAG AA)", () => {
  const surfaces = ["background", "card", "muted", "input"] as const;
  const texts = [
    "foreground",
    "mutedForeground",
    "linkPrimary",
    "linkSecondary",
  ] as const;

  for (const text of texts) {
    for (const surface of surfaces) {
      it(`reads ${text} on ${surface}`, () => {
        expect(
          contrast(darkColors[text], darkColors[surface]),
        ).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("reads the main action's label on its fill", () => {
    expect(
      contrast(darkColors.primaryForeground, darkColors.primary),
    ).toBeGreaterThanOrEqual(4.5);
  });

  for (const tone of [
    "destructive",
    "success",
    "warning",
    "info",
    "caution",
  ] as const) {
    it(`reads the ${tone} text on its soft fill`, () => {
      expect(
        contrast(
          darkColors[`${tone}SoftForeground`],
          darkColors[`${tone}Soft`],
        ),
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});
