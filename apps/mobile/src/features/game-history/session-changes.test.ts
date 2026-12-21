import { describe, expect, it } from "vitest";

import { differsFromStart } from "./session-changes";

const PREFS = JSON.stringify({ boardVisibility: "never" });
const OTHER_PREFS = JSON.stringify({ boardVisibility: "always" });

describe("differsFromStart", () => {
  describe("a resumed game", () => {
    const start = { moves: ["e4", "e5"], prefsKey: PREFS, resumed: true };

    it("has nothing to write when opened and left as it was", () => {
      expect(
        differsFromStart(start, { moves: ["e4", "e5"], prefsKey: PREFS }),
      ).toBe(false);
    });

    it("differs once a move is played", () => {
      expect(
        differsFromStart(start, {
          moves: ["e4", "e5", "Nf3"],
          prefsKey: PREFS,
        }),
      ).toBe(true);
    });

    it("differs once a move is taken back", () => {
      expect(differsFromStart(start, { moves: ["e4"], prefsKey: PREFS })).toBe(
        true,
      );
    });

    it("differs when a move was replaced by another, at the same count", () => {
      expect(
        differsFromStart(start, { moves: ["e4", "c5"], prefsKey: PREFS }),
      ).toBe(true);
    });

    it("differs once it is resigned without a move", () => {
      expect(
        differsFromStart(start, {
          moves: ["e4", "e5"],
          result: "loss",
          prefsKey: PREFS,
        }),
      ).toBe(true);
    });

    it("differs once its preferences are changed mid-game", () => {
      expect(
        differsFromStart(start, { moves: ["e4", "e5"], prefsKey: OTHER_PREFS }),
      ).toBe(true);
    });

    it("differs once its audit record grows, a peek with no move", () => {
      const recorded = { ...start, recordKey: '{"peeks":1}' };
      expect(
        differsFromStart(recorded, {
          moves: ["e4", "e5"],
          prefsKey: PREFS,
          recordKey: '{"peeks":1}',
        }),
      ).toBe(false);
      expect(
        differsFromStart(recorded, {
          moves: ["e4", "e5"],
          prefsKey: PREFS,
          recordKey: '{"peeks":2}',
        }),
      ).toBe(true);
    });
  });

  describe("a new game", () => {
    const start = { moves: [], prefsKey: PREFS, resumed: false };

    it("has nothing to write before its first move", () => {
      expect(differsFromStart(start, { moves: [], prefsKey: PREFS })).toBe(
        false,
      );
    });

    it("differs once the first move is played", () => {
      expect(differsFromStart(start, { moves: ["e4"], prefsKey: PREFS })).toBe(
        true,
      );
    });

    it("leaves no row when resigned or re-configured before any move", () => {
      expect(
        differsFromStart(start, { moves: [], result: "loss", prefsKey: PREFS }),
      ).toBe(false);
      expect(
        differsFromStart(start, { moves: [], prefsKey: OTHER_PREFS }),
      ).toBe(false);
    });
  });

  describe("a new game started from moves set up before it", () => {
    const start = { moves: ["e4", "e5"], prefsKey: PREFS, resumed: false };

    it("has nothing to write while nothing has happened since it began", () => {
      expect(
        differsFromStart(start, { moves: ["e4", "e5"], prefsKey: PREFS }),
      ).toBe(false);
    });

    it("leaves no row when resigned or re-configured before any move", () => {
      expect(
        differsFromStart(start, {
          moves: ["e4", "e5"],
          result: "loss",
          prefsKey: PREFS,
        }),
      ).toBe(false);
      expect(
        differsFromStart(start, { moves: ["e4", "e5"], prefsKey: OTHER_PREFS }),
      ).toBe(false);
    });

    it("differs once a move is played after the set-up ones", () => {
      expect(
        differsFromStart(start, {
          moves: ["e4", "e5", "Nf3"],
          prefsKey: PREFS,
        }),
      ).toBe(true);
    });
  });
});
