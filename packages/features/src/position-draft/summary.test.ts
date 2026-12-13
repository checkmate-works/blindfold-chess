import { describe, expect, it } from "vitest";

import { emptyPositionDraftPayload } from "./payload";
import { summarizePositionDraft } from "./summary";

const UPDATED_AT = new Date("2026-12-13T01:02:03.000Z");

describe("summarizePositionDraft", () => {
  it("shows the title and position of a readable draft", () => {
    expect(
      summarizePositionDraft({
        id: "d1",
        kind: "memory",
        revision: 3,
        updatedAt: UPDATED_AT,
        payload: {
          ...emptyPositionDraftPayload(),
          title: "Endgame",
          fen: "8/8/8/8/8/8/8/K6k w - - 0 1",
        },
      }),
    ).toEqual({
      id: "d1",
      kind: "memory",
      title: "Endgame",
      fen: "8/8/8/8/8/8/8/K6k w - - 0 1",
      revision: 3,
      updatedAt: "2026-12-13T01:02:03.000Z",
      readable: true,
      unreadableReason: null,
    });
  });

  it("turns an empty title and FEN into null", () => {
    const summary = summarizePositionDraft({
      id: "d1",
      kind: "puzzle",
      revision: 1,
      updatedAt: UPDATED_AT,
      payload: emptyPositionDraftPayload(),
    });
    expect(summary.title).toBeNull();
    expect(summary.fen).toBeNull();
    expect(summary.readable).toBe(true);
  });

  it("lists a draft from a newer app as unreadable with the reason", () => {
    expect(
      summarizePositionDraft({
        id: "d2",
        kind: "puzzle",
        revision: 5,
        updatedAt: UPDATED_AT,
        payload: { version: 9, title: "Future" },
      }),
    ).toEqual({
      id: "d2",
      kind: "puzzle",
      title: null,
      fen: null,
      revision: 5,
      updatedAt: "2026-12-13T01:02:03.000Z",
      readable: false,
      unreadableReason: "newerVersion",
    });
  });

  it("lists a malformed draft as unreadable instead of dropping it", () => {
    const summary = summarizePositionDraft({
      id: "d3",
      kind: "memory",
      revision: 1,
      updatedAt: UPDATED_AT,
      payload: { version: 1 },
    });
    expect(summary.readable).toBe(false);
    expect(summary.unreadableReason).toBe("invalid");
  });

  it("normalises a string timestamp to ISO 8601", () => {
    const summary = summarizePositionDraft({
      id: "d1",
      kind: "memory",
      revision: 1,
      updatedAt: "2026-12-13 01:02:03+00",
      payload: emptyPositionDraftPayload(),
    });
    expect(summary.updatedAt).toBe("2026-12-13T01:02:03.000Z");
  });
});
