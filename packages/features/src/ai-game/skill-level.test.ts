import { describe, expect, it } from "vitest";

import { buildSkillLevelCommands } from "./skill-level";
import type { SkillLevel } from "./types";

describe("buildSkillLevelCommands", () => {
  it("should set Skill Level for any level", () => {
    const commands = buildSkillLevelCommands(10 as SkillLevel);
    expect(commands[0]).toBe("setoption name Skill Level value 10");
  });

  it("should enable UCI_LimitStrength and set Elo for levels below 20", () => {
    const commands = buildSkillLevelCommands(5 as SkillLevel);
    expect(commands).toEqual([
      "setoption name Skill Level value 5",
      "setoption name UCI_LimitStrength value true",
      "setoption name UCI_Elo value 1720",
    ]);
  });

  it("should set Elo 3120 for level 19 (boundary)", () => {
    const commands = buildSkillLevelCommands(19 as SkillLevel);
    expect(commands).toContain("setoption name UCI_Elo value 3120");
  });

  it("should return exactly 3 commands for limited strength levels", () => {
    for (let level = 1; level <= 19; level++) {
      const commands = buildSkillLevelCommands(level as SkillLevel);
      expect(commands).toHaveLength(3);
    }
  });

  it("should always start with Skill Level command", () => {
    for (let level = 1; level <= 20; level++) {
      const commands = buildSkillLevelCommands(level as SkillLevel);
      expect(commands[0]).toMatch(/^setoption name Skill Level value \d+$/);
    }
  });

  it("should produce strictly increasing Elo within Stockfish's range", () => {
    let previousElo = 0;
    for (let level = 1; level <= 19; level++) {
      const commands = buildSkillLevelCommands(level as SkillLevel);
      const eloCommand = commands.find((c) => c.includes("UCI_Elo"));
      const elo = parseInt(eloCommand!.split("value ")[1], 10);
      expect(elo).toBeGreaterThan(previousElo);
      expect(elo).toBeGreaterThanOrEqual(1320);
      expect(elo).toBeLessThanOrEqual(3190);
      previousElo = elo;
    }
  });

  it("should produce full command set for level 1 (minimum)", () => {
    const commands = buildSkillLevelCommands(1 as SkillLevel);
    expect(commands).toEqual([
      "setoption name Skill Level value 1",
      "setoption name UCI_LimitStrength value true",
      "setoption name UCI_Elo value 1320",
    ]);
  });

  it("should play level 20 at full strength", () => {
    const commands = buildSkillLevelCommands(20 as SkillLevel);
    expect(commands).toEqual([
      "setoption name Skill Level value 20",
      "setoption name UCI_LimitStrength value false",
    ]);
  });
});
