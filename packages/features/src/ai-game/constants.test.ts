import { describe, expect, it } from "vitest";

import {
  STOCKFISH_MAX_ELO,
  STOCKFISH_MIN_ELO,
  formatSkillLevelElo,
  getEloForSkillLevel,
  isLimitedStrength,
} from "./constants";
import type { SkillLevel } from "./types";

const ALL_LEVELS = Array.from({ length: 20 }, (_, i) => (i + 1) as SkillLevel);
const CAPPED_LEVELS = ALL_LEVELS.filter((level) => level < 20);

describe("getEloForSkillLevel", () => {
  it("starts level 1 at the lowest rating Stockfish accepts", () => {
    expect(getEloForSkillLevel(1)).toBe(STOCKFISH_MIN_ELO);
    expect(getEloForSkillLevel(1)).toBe(1320);
  });

  it("adds 100 per level up to level 19", () => {
    expect(getEloForSkillLevel(2)).toBe(1420);
    expect(getEloForSkillLevel(10)).toBe(2220);
    expect(getEloForSkillLevel(19)).toBe(3120);
  });

  it("keeps every capped level inside Stockfish's UCI_Elo range", () => {
    for (const level of CAPPED_LEVELS) {
      const elo = getEloForSkillLevel(level);
      expect(elo).toBeGreaterThanOrEqual(STOCKFISH_MIN_ELO);
      expect(elo).toBeLessThanOrEqual(STOCKFISH_MAX_ELO);
    }
  });

  it("reports the top of the range for full strength", () => {
    expect(getEloForSkillLevel(20)).toBe(STOCKFISH_MAX_ELO);
    expect(getEloForSkillLevel(20)).toBe(3190);
  });

  it("increases strictly with level", () => {
    let previousElo = 0;
    for (const level of ALL_LEVELS) {
      const elo = getEloForSkillLevel(level);
      expect(elo).toBeGreaterThan(previousElo);
      previousElo = elo;
    }
  });
});

describe("isLimitedStrength", () => {
  it("caps levels 1-19", () => {
    for (const level of CAPPED_LEVELS) {
      expect(isLimitedStrength(level)).toBe(true);
    }
  });

  it("plays level 20 at full strength", () => {
    expect(isLimitedStrength(20)).toBe(false);
  });
});

describe("formatSkillLevelElo", () => {
  it("shows a capped level's rating as the bare number", () => {
    expect(formatSkillLevelElo(1)).toBe("1320");
    expect(formatSkillLevelElo(19)).toBe("3120");
  });

  it("marks full strength as stronger than the top of the range", () => {
    expect(formatSkillLevelElo(20)).toBe("3190+");
  });
});
