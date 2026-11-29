import { describe, expect, it } from "vitest";

import { winnerSide } from "./winner-side";

describe("winnerSide", () => {
  it("names the player's side when the player won", () => {
    expect(winnerSide("win", "white")).toBe("white");
    expect(winnerSide("win", "black")).toBe("black");
  });

  it("names the other side when the player lost", () => {
    expect(winnerSide("loss", "white")).toBe("black");
    expect(winnerSide("loss", "black")).toBe("white");
  });

  it("names no side for a draw", () => {
    expect(winnerSide("draw", "white")).toBeNull();
    expect(winnerSide("draw", "black")).toBeNull();
  });
});
