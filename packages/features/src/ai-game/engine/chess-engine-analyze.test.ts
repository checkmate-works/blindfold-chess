import type { Fen } from "@blindfold-chess/types";
import { describe, expect, it, vi } from "vitest";

import { ChessEngine } from "./chess-engine";
import type { UciMessageChannel } from "./message-channel";

const BLACK_TO_MOVE = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1" as Fen;
const LIMITS = { multiPv: 2, depth: 18, movetimeMs: 2000 };

/** A channel that shakes hands by itself; the test plays the search. */
function setup() {
  const handlers = new Set<(message: string) => void>();
  const reply = (message: string) => handlers.forEach((h) => h(message));
  const send = vi.fn((command: string) => {
    if (command === "uci") queueMicrotask(() => reply("uciok"));
    if (command === "isready") queueMicrotask(() => reply("readyok"));
  });
  const channel: UciMessageChannel = {
    send,
    onMessage(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    onError: () => () => {},
    terminate: () => {},
  };
  const sent = () => send.mock.calls.map(([command]) => command);
  return { engine: new ChessEngine(() => channel), reply, sent };
}

describe("ChessEngine.analyze", () => {
  it("reports candidates from white's perspective and resets MultiPV", async () => {
    const { engine, reply, sent } = setup();
    const onUpdate = vi.fn();
    await engine.initialize();
    const result = engine.analyze(BLACK_TO_MOVE, { ...LIMITS, onUpdate });
    await vi.waitFor(() =>
      expect(sent()).toContain("go depth 18 movetime 2000"),
    );

    reply("info depth 9 multipv 1 score cp -20 pv e8d7");
    reply("info depth 9 multipv 2 score mate -3 pv e8f8");
    reply("bestmove e8d7");

    const lines = [
      { depth: 9, score: 20, pv: ["e8d7"] },
      { depth: 9, score: 10000, mate: 3, pv: ["e8f8"] },
    ];
    expect(await result).toEqual(lines);
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith(lines);
    expect(sent()).toContain("setoption name MultiPV value 2");
    expect(sent().at(-1)).toBe("setoption name MultiPV value 1");
  });

  it("stops the search on abort and is free for the next one", async () => {
    const { engine, reply, sent } = setup();
    const controller = new AbortController();
    await engine.initialize();
    const first = engine.analyze(BLACK_TO_MOVE, {
      ...LIMITS,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(sent().at(-1)).toMatch(/^go /));

    controller.abort();
    expect(sent().at(-1)).toBe("stop");
    reply("bestmove e8d7");
    expect(await first).toEqual([]);

    const second = engine.analyze(BLACK_TO_MOVE, LIMITS);
    await vi.waitFor(() => expect(sent().at(-1)).toMatch(/^go /));
    reply("bestmove e8d7");
    await expect(second).resolves.toEqual([]);
  });

  it("does not search when aborted before the engine is up", async () => {
    const { engine, sent } = setup();
    const signal = AbortSignal.abort();
    expect(await engine.analyze(BLACK_TO_MOVE, { ...LIMITS, signal })).toEqual(
      [],
    );
    expect(sent().some((command) => command.startsWith("go"))).toBe(false);
  });
});
