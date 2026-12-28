import { describe, expect, it } from "vitest";

import type { PersistentStorage } from "../common/persistent-storage";

import { emptyPositionDraftPayload } from "./payload";
import {
  addUnansweredKey,
  clearPendingPositionDraft,
  pendingPositionDraftKey,
  readPendingPositionDraft,
  writePendingPositionDraft,
} from "./pending";
import type { PendingPositionDraft } from "./types";

function syncStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PersistentStorage = {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value);
    },
  };
  return { storage, data };
}

function asyncStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PersistentStorage = {
    get: async (key) => {
      await Promise.resolve();
      return data.get(key) ?? null;
    },
    set: async (key, value) => {
      await Promise.resolve();
      data.set(key, value);
    },
  };
  return { storage, data };
}

function entry(overrides: Partial<PendingPositionDraft> = {}) {
  return {
    v: 1,
    kind: "memory",
    draftId: "d1",
    baseRevision: 4,
    payload: { ...emptyPositionDraftPayload(), title: "Unsaved" },
    savedAt: "2026-12-13T00:00:00.000Z",
    ...overrides,
  } satisfies PendingPositionDraft;
}

describe("addUnansweredKey", () => {
  it("names each content once, the latest last, and drops the oldest beyond the limit", () => {
    expect(addUnansweredKey(["a", "b"], "a")).toEqual(["b", "a"]);
    expect(addUnansweredKey(["a", "b", "c", "d", "e"], "f")).toEqual([
      "b",
      "c",
      "d",
      "e",
      "f",
    ]);
  });
});

describe("pending position draft storage", () => {
  it("keys a saved draft by its id and a new draft by its kind", () => {
    expect(pendingPositionDraftKey("puzzle", "abc")).toBe(
      "blindfold_chess_position_draft_pending_abc",
    );
    expect(pendingPositionDraftKey("puzzle", null)).toBe(
      "blindfold_chess_position_draft_pending_new_puzzle",
    );
    expect(pendingPositionDraftKey("memory", null)).toBe(
      "blindfold_chess_position_draft_pending_new_memory",
    );
  });

  it.each([
    ["synchronous", syncStorage],
    ["asynchronous", asyncStorage],
  ])("round-trips an entry through %s storage", async (_label, make) => {
    const { storage } = make();
    await writePendingPositionDraft(storage, entry());
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toEqual(entry());
  });

  it("keeps the unanswered saves, and drops what is not one", async () => {
    const { storage } = syncStorage();
    await writePendingPositionDraft(storage, entry({ unansweredKeys: ["a"] }));
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toEqual(entry({ unansweredKeys: ["a"] }));
    for (const unansweredKeys of ["a", [1, null], []]) {
      storage.set(
        pendingPositionDraftKey("memory", "d1"),
        JSON.stringify({ ...entry(), unansweredKeys }),
      );
      await expect(
        readPendingPositionDraft(storage, "memory", "d1"),
      ).resolves.toEqual(entry());
    }
  });

  it("keeps the id a new draft was sent under, and none for a draft that exists", async () => {
    const { storage } = syncStorage();
    const fresh = entry({
      draftId: null,
      baseRevision: null,
      newDraftId: "n1",
    });
    await writePendingPositionDraft(storage, fresh);
    await expect(
      readPendingPositionDraft(storage, "memory", null),
    ).resolves.toEqual(fresh);
    await writePendingPositionDraft(storage, entry({ newDraftId: "n1" }));
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toEqual(entry());
  });

  it("keeps an unsaved new draft apart from each kind and each saved draft", async () => {
    const { storage } = syncStorage();
    const newPuzzle = entry({
      kind: "puzzle",
      draftId: null,
      baseRevision: null,
    });
    await writePendingPositionDraft(storage, newPuzzle);
    await expect(
      readPendingPositionDraft(storage, "puzzle", null),
    ).resolves.toEqual(newPuzzle);
    await expect(
      readPendingPositionDraft(storage, "memory", null),
    ).resolves.toBeNull();
    await expect(
      readPendingPositionDraft(storage, "puzzle", "d1"),
    ).resolves.toBeNull();
  });

  it("reads nothing after the entry is cleared, by writing an empty string", async () => {
    const { storage, data } = asyncStorage();
    await writePendingPositionDraft(storage, entry());
    await clearPendingPositionDraft(storage, "memory", "d1");
    expect(data.get(pendingPositionDraftKey("memory", "d1"))).toBe("");
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toBeNull();
  });

  it("reads nothing when no entry was written", async () => {
    const { storage } = syncStorage();
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toBeNull();
  });

  it.each([
    ["text that is not JSON", "{not json"],
    ["a different entry format", JSON.stringify({ ...entry(), v: 2 })],
    ["an entry of the other kind", JSON.stringify(entry({ kind: "puzzle" }))],
    ["an entry for another draft", JSON.stringify(entry({ draftId: "d2" }))],
    [
      "a fractional base revision",
      JSON.stringify({ ...entry(), baseRevision: 1.5 }),
    ],
    ["a missing savedAt", JSON.stringify({ ...entry(), savedAt: undefined })],
    [
      "a payload from a newer app",
      JSON.stringify({ ...entry(), payload: { version: 2 } }),
    ],
  ])("reads %s as nothing and leaves it in place", async (_label, stored) => {
    const key = pendingPositionDraftKey("memory", "d1");
    const { storage, data } = syncStorage({ [key]: stored });
    await expect(
      readPendingPositionDraft(storage, "memory", "d1"),
    ).resolves.toBeNull();
    expect(data.get(key)).toBe(stored);
  });
});
