import { describe, expect, it } from "vitest";

import { localized } from "./types";

const TITLE = { en: "Moves", ja: "動き", "pt-BR": "Lances" };

describe("localized", () => {
  it("reads the copy of the exact locale", () => {
    expect(localized(TITLE, "ja")).toBe("動き");
  });

  it("reads the regional copy for a bare language", () => {
    expect(localized(TITLE, "pt")).toBe("Lances");
  });

  it("falls back to English for a locale without a copy", () => {
    expect(localized(TITLE, "es")).toBe("Moves");
    expect(localized(TITLE, "fr")).toBe("Moves");
  });
});
