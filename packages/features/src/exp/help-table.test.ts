import { describe, expect, it } from "vitest";

import {
  MISS_BONUS,
  MODULE_WEIGHT,
  NO_ACCURACY_BONUS_MULTIPLIER,
} from "./constants";
import {
  EXP_WEIGHT_TABLE_ORDER,
  MISS_BONUS_TABLE_ROWS,
  formatMultiplier,
} from "./help-table";

describe("EXP_WEIGHT_TABLE_ORDER", () => {
  it("lists the seven modules lightweight first", () => {
    expect(EXP_WEIGHT_TABLE_ORDER).toEqual([
      "coordinate_quiz",
      "square_colors",
      "legal_moves",
      "board_symmetry",
      "position_memory",
      "diagonal_quiz",
      "route_planner",
    ]);
  });

  it("names only modules that have a weight of their own", () => {
    for (const menuType of EXP_WEIGHT_TABLE_ORDER) {
      expect(MODULE_WEIGHT).toHaveProperty(menuType);
    }
  });
});

describe("MISS_BONUS_TABLE_ROWS", () => {
  it("shows every rung of the ladder first, in order", () => {
    expect(MISS_BONUS_TABLE_ROWS.slice(0, MISS_BONUS.length)).toEqual(
      MISS_BONUS,
    );
  });

  it("ends with the miss count after the last rung at the no-bonus multiplier", () => {
    expect(MISS_BONUS_TABLE_ROWS.at(-1)).toEqual({
      misses: (MISS_BONUS.at(-1)?.misses ?? -1) + 1,
      multiplier: NO_ACCURACY_BONUS_MULTIPLIER,
    });
  });

  it("reads 0 to 3 misses at 1.5, 1.2, 1.1 and 1", () => {
    expect(MISS_BONUS_TABLE_ROWS).toEqual([
      { misses: 0, multiplier: 1.5 },
      { misses: 1, multiplier: 1.2 },
      { misses: 2, multiplier: 1.1 },
      { misses: 3, multiplier: 1 },
    ]);
  });
});

describe("formatMultiplier", () => {
  it("shows a whole number with one decimal place", () => {
    expect(formatMultiplier(1)).toBe("×1.0");
    expect(formatMultiplier(2)).toBe("×2.0");
  });

  it("shows a one-decimal multiplier as is", () => {
    expect(formatMultiplier(1.5)).toBe("×1.5");
    expect(formatMultiplier(1.1)).toBe("×1.1");
  });

  it("keeps every decimal instead of rounding", () => {
    expect(formatMultiplier(1.25)).toBe("×1.25");
    expect(formatMultiplier(1.125)).toBe("×1.125");
  });
});
