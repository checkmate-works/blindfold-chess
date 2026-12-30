import { describe, expect, it } from "vitest";

import { foldForSearch } from "./fold-for-search";

describe("foldForSearch", () => {
  it("drops case and accents", () => {
    expect(foldForSearch("JAPÓN")).toBe("japon");
    expect(foldForSearch("São Tomé")).toBe("sao tome");
  });

  it("gives the same for a composed and a decomposed letter", () => {
    expect(foldForSearch("ガーナ".normalize("NFC"))).toBe(
      foldForSearch("ガーナ".normalize("NFD")),
    );
  });
});
