// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useAmbiguousMoveHint } from "./use-ambiguous-move-hint";

// Knights on b1 and f3 both reach d2. White to move.
const TWO_KNIGHTS = "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1";

function setup(ply = 10) {
  return renderHook(
    ({ fen, ply: currentPly }) =>
      useAmbiguousMoveHint({ currentFen: fen, ply: currentPly }),
    { initialProps: { fen: TWO_KNIGHTS, ply } },
  );
}

describe("useAmbiguousMoveHint", () => {
  it("leaves the first ambiguous refusal to the plain error", () => {
    const { result } = setup();

    act(() => result.current.noteRefusedMove("Nd2"));

    expect(result.current.hint).toBeNull();
  });

  it("explains the second one, naming the moves it could have meant", () => {
    const { result } = setup();

    act(() => result.current.noteRefusedMove("Nd2"));
    act(() => result.current.noteRefusedMove("Nd2"));

    expect(result.current.hint?.move).toBe("Nd2");
    expect([...(result.current.hint?.candidates ?? [])].sort()).toEqual([
      "Nbd2",
      "Nfd2",
    ]);
  });

  it("does not count refusals for other reasons", () => {
    const { result } = setup();

    act(() => result.current.noteRefusedMove("Nd2"));
    act(() => result.current.noteRefusedMove("Nh5")); // no knight reaches h5
    act(() => result.current.noteRefusedMove("zz"));

    expect(result.current.hint).toBeNull();
  });

  it("goes away once read, and a later ambiguous refusal brings it back", () => {
    const { result } = setup();

    act(() => result.current.noteRefusedMove("Nd2"));
    act(() => result.current.noteRefusedMove("Nd2"));
    act(() => result.current.dismiss());
    expect(result.current.hint).toBeNull();

    act(() => result.current.noteRefusedMove("Nd2"));
    expect(result.current.hint?.move).toBe("Nd2");
  });

  it("is shown only in the position it was refused in", () => {
    const { result, rerender } = setup(10);

    act(() => result.current.noteRefusedMove("Nd2"));
    act(() => result.current.noteRefusedMove("Nd2"));
    rerender({ fen: TWO_KNIGHTS, ply: 12 });

    expect(result.current.hint).toBeNull();
  });
});
