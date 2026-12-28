import type { PositionDraftSummary } from "@blindfold-chess/features/position-draft";
import { describe, expect, it } from "vitest";

import { createPuzzleChoices } from "./create-puzzle-choices";

const draft = (
  id: string,
  over: Partial<PositionDraftSummary> = {},
): PositionDraftSummary => ({
  id,
  kind: "puzzle",
  title: null,
  fen: null,
  revision: 1,
  updatedAt: "2026-12-01T00:00:00.000Z",
  readable: true,
  unreadableReason: null,
  ...over,
});
const memory = (id: string) => draft(id, { kind: "memory" });
const unreadable = (id: string) =>
  draft(id, { readable: false, unreadableReason: "newerVersion" });

describe("createPuzzleChoices", () => {
  it("opens the composer when there is no puzzle draft", () => {
    expect(createPuzzleChoices({ drafts: [], limit: 20 })).toEqual({
      kind: "compose",
    });
    expect(createPuzzleChoices({ drafts: [memory("m")], limit: 20 })).toEqual({
      kind: "compose",
    });
  });

  it.each([null, "failed"] as const)(
    "offers the list without a number while the drafts are %s",
    (list) => {
      expect(createPuzzleChoices(list)).toEqual({
        kind: "choose",
        fullAt: null,
        latest: null,
        all: "unknown",
      });
    },
  );

  it("offers a single draft alone", () => {
    const only = draft("a");
    expect(
      createPuzzleChoices({ drafts: [memory("m"), only], limit: 20 }),
    ).toEqual({ kind: "choose", fullAt: null, latest: only, all: null });
  });

  it("offers the newest of several and the list of puzzles", () => {
    const newest = draft("a");
    expect(
      createPuzzleChoices({
        drafts: [memory("m"), newest, draft("b")],
        limit: 20,
      }),
    ).toEqual({ kind: "choose", fullAt: null, latest: newest, all: 2 });
  });

  it("passes over a draft this app cannot open, which the list explains", () => {
    const readable = draft("b");
    expect(
      createPuzzleChoices({ drafts: [unreadable("a"), readable], limit: 20 }),
    ).toMatchObject({ latest: readable, all: 2 });
    expect(
      createPuzzleChoices({ drafts: [unreadable("a")], limit: 20 }),
    ).toMatchObject({ latest: null, all: 1 });
  });

  it("closes a new puzzle at the limit and always leads to the list", () => {
    expect(
      createPuzzleChoices({ drafts: [draft("a"), memory("m")], limit: 2 }),
    ).toMatchObject({ fullAt: 2, latest: { id: "a" }, all: 1 });
    expect(
      createPuzzleChoices({ drafts: [memory("m"), memory("n")], limit: 2 }),
    ).toEqual({ kind: "choose", fullAt: 2, latest: null, all: 0 });
  });
});
