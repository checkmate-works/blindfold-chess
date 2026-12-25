import { describe, expect, it } from "vitest";

import { gameMoveText } from "./move-text";

describe("gameMoveText", () => {
  it("numbers a game from the standard position like a score sheet", () => {
    expect(gameMoveText(null, ["e4", "e5", "Nf3"])).toBe("1. e4 e5 2. Nf3");
  });

  it("opens with the three-dot form when Black moves first, from the position's counter", () => {
    expect(
      gameMoveText("6k1/8/8/8/8/8/8/K6Q b - - 3 12", ["Kg7", "Qh5", "Kf6"]),
    ).toBe("12... Kg7 13. Qh5 Kf6");
  });

  it("reads a position without its counter as move 1", () => {
    expect(gameMoveText("8/8/8/8/8/8/8/K6k w", ["Ka2"])).toBe("1. Ka2");
  });

  it("is empty for a game without moves", () => {
    expect(gameMoveText(null, [])).toBe("");
  });
});
