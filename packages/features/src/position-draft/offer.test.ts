import { describe, expect, it } from "vitest";

import { positionDraftOffer } from "./offer";
import type { PositionDraftSummary } from "./types";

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

describe("positionDraftOffer", () => {
  it("offers nothing without a draft of the kind", () => {
    expect(positionDraftOffer([], "puzzle")).toBeNull();
    expect(positionDraftOffer([memory("m")], "puzzle")).toBeNull();
  });

  it("offers a single draft alone, whatever the other kind has", () => {
    const only = draft("a");
    expect(positionDraftOffer([memory("m"), only], "puzzle")).toEqual({
      latest: only,
      count: 1,
      hasMore: false,
    });
  });

  it("offers the newest of several and the rest", () => {
    const newest = memory("m");
    expect(
      positionDraftOffer([draft("a"), newest, memory("n")], "memory"),
    ).toEqual({ latest: newest, count: 2, hasMore: true });
  });

  it("passes over a draft this build cannot open, which the list explains", () => {
    const readable = draft("b");
    expect(positionDraftOffer([unreadable("a"), readable], "puzzle")).toEqual({
      latest: readable,
      count: 2,
      hasMore: true,
    });
    expect(positionDraftOffer([unreadable("a")], "puzzle")).toEqual({
      latest: null,
      count: 1,
      hasMore: true,
    });
  });
});
