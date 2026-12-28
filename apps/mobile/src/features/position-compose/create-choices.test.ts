import type { PositionDraftSummary } from "@blindfold-chess/features/position-draft";
import { describe, expect, it } from "vitest";

import { createChoices } from "./create-choices";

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

describe("createChoices", () => {
  it("opens the composer when there is no puzzle draft", () => {
    expect(createChoices("puzzle", { drafts: [], limit: 20 })).toEqual({
      kind: "compose",
    });
    expect(
      createChoices("puzzle", { drafts: [memory("m")], limit: 20 }),
    ).toEqual({
      kind: "compose",
    });
  });

  it.each([null, "failed"] as const)(
    "offers the list without a number while the drafts are %s",
    (list) => {
      expect(createChoices("puzzle", list)).toEqual({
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
      createChoices("puzzle", { drafts: [memory("m"), only], limit: 20 }),
    ).toEqual({
      kind: "choose",
      fullAt: null,
      latest: only,
      all: null,
    });
  });

  it("offers the newest of several and the list of puzzles", () => {
    const newest = draft("a");
    expect(
      createChoices("puzzle", {
        drafts: [memory("m"), newest, draft("b")],
        limit: 20,
      }),
    ).toEqual({ kind: "choose", fullAt: null, latest: newest, all: 2 });
  });

  it("passes over a draft this app cannot open, which the list explains", () => {
    const readable = draft("b");
    expect(
      createChoices("puzzle", {
        drafts: [unreadable("a"), readable],
        limit: 20,
      }),
    ).toMatchObject({ latest: readable, all: 2 });
    expect(
      createChoices("puzzle", { drafts: [unreadable("a")], limit: 20 }),
    ).toMatchObject({ latest: null, all: 1 });
  });

  it("closes a new puzzle at the limit and always leads to the list", () => {
    expect(
      createChoices("puzzle", { drafts: [draft("a"), memory("m")], limit: 2 }),
    ).toMatchObject({ fullAt: 2, latest: { id: "a" }, all: 1 });
    expect(
      createChoices("puzzle", { drafts: [memory("m"), memory("n")], limit: 2 }),
    ).toEqual({ kind: "choose", fullAt: 2, latest: null, all: 0 });
  });

  it("offers the drafts of the kind the list is about, and only those", () => {
    const list = { drafts: [draft("a"), memory("m"), draft("b")], limit: 20 };
    expect(createChoices("memory", list)).toEqual({
      kind: "choose",
      fullAt: null,
      latest: memory("m"),
      all: null,
    });
    expect(
      createChoices("memory", { drafts: [draft("a")], limit: 20 }),
    ).toEqual({ kind: "compose" });
    expect(createChoices("memory", { drafts: [draft("a")], limit: 1 })).toEqual(
      { kind: "choose", fullAt: 1, latest: null, all: 0 },
    );
  });
});
