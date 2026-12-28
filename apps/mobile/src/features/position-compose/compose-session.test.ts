import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import type { MobilePositionDraft } from "@blindfold-chess/features/mobile-api";
import {
  emptyPositionDraftPayload,
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS as DEBOUNCE_MS,
  POSITION_DRAFT_RETRY_MS as RETRY_MS,
  readPendingPositionDraft,
  writePendingPositionDraft,
  type PositionDraftKind,
  type PositionDraftPayload,
} from "@blindfold-chess/features/position-draft";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createComposeSession,
  type ComposeSessionDeps,
} from "./compose-session";

const updatedAt = "2026-12-01T00:00:00.000Z";
const NO_DROPS = {
  droppedThemeIds: [],
  droppedChunkIds: [],
  forkSource: "none" as const,
};

const payloadOf = (
  changes: Partial<PositionDraftPayload> = {},
): PositionDraftPayload => ({ ...emptyPositionDraftPayload(), ...changes });

/** Content that passes every publish check. */
const FINISHED = {
  fen: STARTING_FEN,
  solution: [{ san: "e4", note: "" }],
  title: "Open game",
};

const draftOf = (
  changes: Partial<MobilePositionDraft> = {},
): MobilePositionDraft => ({
  id: "d-1",
  kind: "puzzle",
  revision: 3,
  payloadVersion: 1,
  payload: payloadOf(FINISHED),
  updatedAt,
  references: NO_DROPS,
  ...changes,
});

const savedAs = (revision: number) => ({ id: "d-1", revision, updatedAt });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Numbers the ids of new drafts, across sessions. */
let ids = 0;

function setUp(
  kind: PositionDraftKind = "puzzle",
  /** The device's storage, to share one between two sessions. */
  entries = new Map<string, string>(),
) {
  const storage = {
    get: vi.fn(async (key: string) => entries.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      entries.set(key, value);
    }),
  };
  const api = {
    fetchDraft: vi.fn<ComposeSessionDeps["fetchDraft"]>(async () =>
      draftOf({ kind }),
    ),
    createDraft: vi.fn<ComposeSessionDeps["createDraft"]>(async () =>
      savedAs(1),
    ),
    saveDraft: vi.fn<ComposeSessionDeps["saveDraft"]>(async (_id, base) =>
      savedAs(base + 1),
    ),
    deleteDraft: vi.fn<ComposeSessionDeps["deleteDraft"]>(async () => null),
    publishDraft: vi.fn<ComposeSessionDeps["publishDraft"]>(async () => ({
      positionId: "p-1",
    })),
  };
  const session = createComposeSession(kind, {
    ...api,
    storage,
    now: Date.now,
    newId: () => `n-${(ids += 1)}`,
  });
  const drafts = vi.fn();
  session.onDraftsChanged(drafts);
  return {
    api,
    storage,
    session,
    drafts,
    pending: (draftId: string | null) =>
      readPendingPositionDraft(storage, kind, draftId),
    keep: (
      draftId: string | null,
      baseRevision: number | null,
      payload: PositionDraftPayload,
    ) =>
      writePendingPositionDraft(storage, {
        v: 1,
        kind,
        draftId,
        baseRevision,
        payload,
        savedAt: updatedAt,
      }),
  };
}

/** A session editing the draft `d-1` at revision 3. */
async function setUpOpen() {
  const t = setUp();
  expect(await t.session.open("d-1")).toBe("ok");
  return t;
}

/** The same with a save refused, since the server is at revision 7. */
async function setUpConflict(server: Partial<MobilePositionDraft> = {}) {
  const t = await setUpOpen();
  t.api.saveDraft.mockResolvedValueOnce({
    error: "draftConflict",
    current: draftOf({
      revision: 7,
      payload: payloadOf({ ...FINISHED, title: "Theirs" }),
      ...server,
    }),
  });
  t.session.update({ title: "Mine" });
  await tick(DEBOUNCE_MS);
  expect(t.session.getState()?.sync).toBe("conflict");
  return t;
}

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a new puzzle", () => {
  it("creates no draft while nothing is entered", async () => {
    const { session, api } = setUp();
    await session.startNew();
    expect(session.getState()).toMatchObject({ link: null, sync: "idle" });
    session.update({ title: "A" });
    session.update({ title: "" });
    await tick(DEBOUNCE_MS * 2);
    session.persistNow();
    expect(await session.flush()).toBe(true);
    expect(api.createDraft).not.toHaveBeenCalled();
  });

  it("creates the draft 5 seconds after the last change", async () => {
    const { session, api, drafts } = setUp();
    await session.startNew();
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS - 1);
    session.update({ title: "AB" });
    await tick(DEBOUNCE_MS - 1);
    expect(api.createDraft).not.toHaveBeenCalled();
    await tick(1);
    expect(api.createDraft).toHaveBeenCalledExactlyOnceWith(
      "puzzle",
      payloadOf({ title: "AB" }),
      expect.any(String),
    );
    expect(session.getState()).toMatchObject({
      link: { draftId: "d-1", revision: 1 },
      sync: "saved",
    });
    expect(drafts).toHaveBeenCalledOnce();
  });

  it("does not put the save off for a change that changes nothing", async () => {
    const { session, api } = setUp();
    await session.startNew();
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS - 1);
    session.update({ title: "A" });
    session.setFlipped(true);
    await tick(1);
    expect(api.createDraft).toHaveBeenCalledOnce();
    expect(session.getState()?.flipped).toBe(true);
  });

  it("starts from what never reached the server, and sends it at once", async () => {
    const { session, api, keep, pending } = setUp();
    await keep(null, null, payloadOf({ title: "Kept" }));
    await session.startNew();
    expect(session.getState()?.payload.title).toBe("Kept");
    await tick();
    expect(api.createDraft).toHaveBeenCalledOnce();
    expect(await pending(null)).toBeNull();
  });

  it("leaves the puzzle being edited first, and does not start as its copy", async () => {
    const { session, api, pending } = setUp();
    const creating = deferred<ReturnType<typeof savedAs>>();
    api.createDraft.mockReturnValueOnce(creating.promise);
    await session.startNew();
    session.update({ title: "First" });
    const started = session.startNew();
    expect(session.getState()).toBeNull();
    await tick();
    expect((await pending(null))?.payload.title).toBe("First");
    creating.resolve(savedAs(1));
    await started;
    expect(session.getState()).toMatchObject({
      payload: payloadOf(),
      link: null,
    });
  });

  it("works on when the device storage fails", async () => {
    const { session, api, storage } = setUp();
    storage.get.mockRejectedValue(new Error("broken"));
    storage.set.mockRejectedValue(new Error("full"));
    api.createDraft.mockResolvedValueOnce({ error: "offline" });
    await session.startNew();
    session.update({ title: "A" });
    expect(await session.flush()).toBe(false);
    expect(session.getState()?.sync).toBe("pendingLocal");
    expect(await session.flush()).toBe(true);
  });
});

describe("saving", () => {
  it("sends what changed during a save together in one more", async () => {
    const { session, api } = await setUpOpen();
    const first = deferred<ReturnType<typeof savedAs>>();
    api.saveDraft.mockReturnValueOnce(first.promise);
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    expect(session.getState()?.sync).toBe("saving");
    session.update({ title: "AB" });
    session.update({ title: "ABC" });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledOnce();
    first.resolve(savedAs(4));
    await tick();
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      "d-1",
      4,
      payloadOf({ ...FINISHED, title: "ABC" }),
    );
    expect(session.getState()).toMatchObject({
      link: { revision: 5 },
      sync: "saved",
    });
  });

  it.each(["offline", "rateLimited", "serverError", "temporarilyUnavailable"])(
    "keeps the content on the device after %s and retries after 60 seconds",
    async (error) => {
      const { session, api, pending } = await setUpOpen();
      api.saveDraft.mockResolvedValueOnce({ error });
      session.update({ title: "A" });
      await tick(DEBOUNCE_MS);
      expect(session.getState()).toMatchObject({
        sync: "pendingLocal",
        errorCode: error,
      });
      expect(await pending("d-1")).toMatchObject({
        baseRevision: 3,
        payload: { title: "A" },
      });
      await tick(RETRY_MS - 1);
      expect(api.saveDraft).toHaveBeenCalledOnce();
      await tick(1);
      expect(api.saveDraft).toHaveBeenCalledTimes(2);
      expect(session.getState()).toMatchObject({
        sync: "saved",
        errorCode: null,
      });
      expect(await pending("d-1")).toBeNull();
    },
  );

  it("retries a passing failure with the next change instead, once", async () => {
    const { session, api } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({ error: "offline" });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    session.update({ title: "AB" });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    await tick(RETRY_MS);
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
  });

  it("does not retry a refusal until something changes", async () => {
    const { session, api, pending } = setUp();
    api.createDraft.mockResolvedValueOnce({ error: "draftLimitReached" });
    await session.startNew();
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    expect(session.getState()).toMatchObject({
      sync: "error",
      errorCode: "draftLimitReached",
    });
    expect((await pending(null))?.payload.title).toBe("A");
    await tick(RETRY_MS * 2);
    session.persistNow();
    await tick();
    expect(api.createDraft).toHaveBeenCalledOnce();
    session.update({ title: "AB" });
    await tick(DEBOUNCE_MS);
    expect(session.getState()?.sync).toBe("saved");
    expect(await pending(null)).toBeNull();
  });

  it("forgets a failure once the content is back to what the server has", async () => {
    const { session, api, pending } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({ error: "offline" });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    session.update({ title: FINISHED.title });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledOnce();
    expect(session.getState()?.sync).toBe("saved");
    expect(await pending("d-1")).toBeNull();
  });

  it("writes unsaved content to the device before trying to save it", async () => {
    const { session, api, pending } = await setUpOpen();
    api.saveDraft.mockReturnValueOnce(new Promise(() => {}));
    session.update({ title: "A" });
    session.persistNow();
    await tick();
    expect(api.saveDraft).toHaveBeenCalledOnce();
    expect(await pending("d-1")).toMatchObject({ payload: { title: "A" } });
  });

  it("moves a later change kept on the device onto the revision just made", async () => {
    const { session, api, pending } = await setUpOpen();
    const first = deferred<ReturnType<typeof savedAs>>();
    api.saveDraft
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(new Promise(() => {}));
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    session.update({ title: "AB" });
    session.persistNow();
    first.resolve(savedAs(4));
    await tick();
    expect(await pending("d-1")).toMatchObject({
      baseRevision: 4,
      payload: { title: "AB" },
    });
  });
});

describe("a conflict", () => {
  it("stops saving, with the content kept on the device", async () => {
    const { session, api, pending } = await setUpConflict();
    expect(session.getState()?.conflict).toEqual({
      serverUpdatedAt: updatedAt,
      serverReadable: true,
    });
    session.update({ title: "Mine still" });
    await tick(RETRY_MS);
    expect(await session.flush()).toBe(false);
    expect(api.saveDraft).toHaveBeenCalledOnce();
    expect(await pending("d-1")).toMatchObject({
      baseRevision: 3,
      payload: { title: "Mine still" },
    });
  });

  it("saves over the server's version with keepMine, and goes on saving", async () => {
    const { session, api } = await setUpConflict();
    expect(await session.keepMine()).toBe(true);
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      "d-1",
      7,
      payloadOf({ ...FINISHED, title: "Mine" }),
    );
    expect(session.getState()).toMatchObject({
      link: { revision: 8 },
      sync: "saved",
      conflict: null,
    });
    session.update({ title: "Later" });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledTimes(3);
  });

  it("takes the server's version with useServer, and goes on saving", async () => {
    const { session, api, pending } = await setUpConflict();
    session.useServer();
    expect(session.getState()).toMatchObject({
      payload: { title: "Theirs" },
      link: { revision: 7 },
      sync: "saved",
      conflict: null,
    });
    await tick();
    expect(await pending("d-1")).toBeNull();
    session.update({ title: "Theirs, edited" });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      "d-1",
      7,
      payloadOf({ ...FINISHED, title: "Theirs, edited" }),
    );
  });

  it("offers only this version when the server's cannot be read", async () => {
    const { session } = await setUpConflict({
      payload: { version: 9 },
      references: null,
    });
    expect(session.getState()?.conflict?.serverReadable).toBe(false);
    session.useServer();
    expect(session.getState()).toMatchObject({
      sync: "conflict",
      payload: { title: "Mine" },
    });
  });

  it("is not raised over a save whose answer was lost", async () => {
    const { session, api } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({
      error: "draftConflict",
      current: draftOf({
        revision: 4,
        payload: payloadOf({ ...FINISHED, title: "A" }),
      }),
    });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    expect(session.getState()).toMatchObject({
      link: { revision: 4 },
      sync: "saved",
      conflict: null,
    });
  });

  /** "A" and then "B" were sent without an answer; "C" is refused over `title`. */
  async function setUpEditedOn(title: string) {
    const t = await setUpOpen();
    t.api.saveDraft
      .mockResolvedValueOnce({ error: "offline" })
      .mockResolvedValueOnce({ error: "offline" })
      .mockResolvedValueOnce({
        error: "draftConflict",
        current: draftOf({
          revision: 4,
          payload: payloadOf({ ...FINISHED, title }),
        }),
      });
    for (const next of ["A", "B", "C"]) {
      t.session.update({ title: next });
      await tick(DEBOUNCE_MS);
    }
    return t;
  }

  it.each(["A", "B"])(
    "is not raised over the unanswered save of %s when edited on since",
    async (stored) => {
      const { session, api, pending } = await setUpEditedOn(stored);
      expect(api.saveDraft).toHaveBeenCalledTimes(4);
      expect(api.saveDraft).toHaveBeenLastCalledWith(
        "d-1",
        4,
        payloadOf({ ...FINISHED, title: "C" }),
      );
      expect(session.getState()).toMatchObject({
        payload: { title: "C" },
        link: { revision: 5 },
        sync: "saved",
        conflict: null,
      });
      expect(await pending("d-1")).toBeNull();
    },
  );

  it("is raised over another device's save after saves without an answer", async () => {
    const { session, api } = await setUpEditedOn("Theirs");
    expect(api.saveDraft).toHaveBeenCalledTimes(3);
    expect(session.getState()?.sync).toBe("conflict");
  });

  it("is not raised over an unanswered save after the app was closed", async () => {
    const entries = new Map<string, string>();
    const first = setUp("puzzle", entries);
    expect(await first.session.open("d-1")).toBe("ok");
    // Stored by the server, but the answer never comes.
    first.api.saveDraft.mockReturnValue(new Promise(() => {}));
    first.session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    first.session.update({ title: "B" });
    first.session.persistNow();
    await tick();

    const { session, api, pending } = setUp("puzzle", entries);
    api.fetchDraft.mockResolvedValue(
      draftOf({
        revision: 4,
        payload: payloadOf({ ...FINISHED, title: "A" }),
      }),
    );
    expect(await session.open("d-1")).toBe("ok");
    await tick();
    expect(api.saveDraft).toHaveBeenCalledExactlyOnceWith(
      "d-1",
      4,
      payloadOf({ ...FINISHED, title: "B" }),
    );
    expect(session.getState()).toMatchObject({ sync: "saved", conflict: null });
    expect(await pending("d-1")).toBeNull();
  });

  it("does not save again into a draft being deleted", async () => {
    const { session, api } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({ error: "offline" });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    const answer =
      deferred<Awaited<ReturnType<ComposeSessionDeps["saveDraft"]>>>();
    api.saveDraft.mockReturnValueOnce(answer.promise);
    session.update({ title: "B" });
    await tick(DEBOUNCE_MS);
    const discarded = session.discard();
    answer.resolve({
      error: "draftConflict",
      current: draftOf({
        revision: 4,
        payload: payloadOf({ ...FINISHED, title: "A" }),
      }),
    });
    expect(await discarded).toBeNull();
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
  });
});

describe("a first save without an answer", () => {
  /** "A" was sent as a new draft; whether the server has it is not known. */
  async function setUpUnanswered(entries = new Map<string, string>()) {
    const t = setUp("puzzle", entries);
    t.api.createDraft.mockResolvedValueOnce({ error: "offline" });
    await t.session.startNew();
    t.session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    return { ...t, id: t.api.createDraft.mock.calls[0]![2] };
  }

  it("goes on as the draft it has made after all", async () => {
    const { session, api, id, pending } = await setUpUnanswered();
    api.createDraft.mockResolvedValueOnce({ error: "draftExists" });
    session.update({ title: "B" });
    await tick(DEBOUNCE_MS);
    expect(api.createDraft).toHaveBeenLastCalledWith(
      "puzzle",
      payloadOf({ title: "B" }),
      id,
    );
    expect(api.saveDraft).toHaveBeenCalledExactlyOnceWith(
      id,
      1,
      payloadOf({ title: "B" }),
    );
    expect(session.getState()).toMatchObject({
      link: { draftId: id, revision: 2 },
      sync: "saved",
    });
    expect(await pending(null)).toBeNull();
    expect(await pending(id)).toBeNull();
  });

  it("is sent under the same id after the app was closed", async () => {
    const entries = new Map<string, string>();
    const { id } = await setUpUnanswered(entries);
    const { session, api } = setUp("puzzle", entries);
    await session.startNew();
    await tick();
    expect(api.createDraft.mock.calls[0]![2]).toBe(id);
    session.leave();
    await session.startNew();
    session.update({ title: "Other" });
    await tick(DEBOUNCE_MS);
    expect(api.createDraft.mock.calls[1]![2]).not.toBe(id);
  });

  it("is kept under the draft when saving into that one fails", async () => {
    const { api, id, pending } = await setUpUnanswered();
    api.createDraft.mockResolvedValueOnce({ error: "draftExists" });
    api.saveDraft.mockResolvedValueOnce({ error: "offline" });
    await tick(RETRY_MS);
    expect(await pending(null)).toBeNull();
    expect(await pending(id)).toMatchObject({
      baseRevision: 1,
      payload: { title: "A" },
    });
  });

  it("is deleted on discarding, should the server have it and it was not saved since", async () => {
    const { session, api, id, pending } = await setUpUnanswered();
    expect(await session.discard()).toBeNull();
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith(id, 1);
    expect(await pending(null)).toBeNull();
  });

  it("can be discarded offline", async () => {
    const { session, api } = await setUpUnanswered();
    api.deleteDraft.mockResolvedValueOnce("offline");
    expect(await session.discard()).toBeNull();
    expect(session.getState()).toBeNull();
  });

  it("is deleted when it is left empty", async () => {
    const { session, api, id, drafts } = await setUpUnanswered();
    session.update({ title: "" });
    expect(session.leave()).toBe("empty");
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith(id, 1);
    await tick();
    expect(drafts).toHaveBeenCalledOnce();
  });

  it("is deleted with the draft it turns out to have made", async () => {
    const { session, api, id } = await setUpUnanswered();
    const answer =
      deferred<Awaited<ReturnType<ComposeSessionDeps["createDraft"]>>>();
    api.createDraft.mockReturnValueOnce(answer.promise);
    session.update({ title: "B" });
    await tick(DEBOUNCE_MS);
    const discarded = session.discard();
    answer.resolve({ error: "draftExists" });
    expect(await discarded).toBeNull();
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith(id);
  });
});

describe("opening a draft", () => {
  it("shows the server's copy, from the side to move, and saves nothing", async () => {
    const { session, api } = setUp();
    const fen = "4k3/8/8/8/8/8/8/R3K3 b - - 0 1";
    api.fetchDraft.mockResolvedValue(draftOf({ payload: payloadOf({ fen }) }));
    expect(await session.open("d-1")).toBe("ok");
    expect(session.getState()).toEqual({
      kind: "puzzle",
      payload: payloadOf({ fen }),
      link: { draftId: "d-1", revision: 3 },
      sync: "idle",
      errorCode: null,
      conflict: null,
      references: NO_DROPS,
      flipped: true,
      target: null,
    });
    await tick(RETRY_MS);
    expect(api.saveDraft).not.toHaveBeenCalled();
  });

  it.each([
    [draftOf({ kind: "memory", payload: payloadOf() }), "wrongKind"],
    [draftOf({ payload: { version: 9 }, references: null }), "newerVersion"],
    [draftOf({ payload: { version: 1 }, references: null }), "unreadable"],
    [{ error: "notFound" }, "notFound"],
    [{ error: "signedOut" }, "signedOut"],
    [{ error: "offline" }, "offline"],
    [{ error: "serverError" }, "failed"],
  ] as const)("starts no session for %o: %s", async (answer, result) => {
    const { session, api } = setUp();
    api.fetchDraft.mockResolvedValue(answer);
    expect(await session.open("d-1")).toBe(result);
    expect(session.getState()).toBeNull();
  });

  it("sends content kept on the device again, on the revision it was edited from", async () => {
    const { session, api, keep, pending } = setUp();
    await keep("d-1", 2, payloadOf({ title: "Kept" }));
    await session.open("d-1");
    expect(session.getState()?.payload.title).toBe("Kept");
    expect(api.saveDraft).toHaveBeenCalledExactlyOnceWith(
      "d-1",
      2,
      payloadOf({ title: "Kept" }),
    );
    await tick();
    expect(await pending("d-1")).toBeNull();
  });

  it("forgets kept content the server turns out to have", async () => {
    const { session, api, keep, pending } = setUp();
    await keep("d-1", 2, payloadOf(FINISHED));
    await session.open("d-1");
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(await pending("d-1")).toBeNull();
  });

  it("waits for the last save of the same draft when it was just left", async () => {
    const { session, api } = await setUpOpen();
    const last = deferred<ReturnType<typeof savedAs>>();
    api.saveDraft.mockReturnValueOnce(last.promise);
    session.update({ title: "A" });
    session.leave();
    const opened = session.open("d-1");
    await tick();
    expect(api.fetchDraft).toHaveBeenCalledOnce();
    last.resolve(savedAs(4));
    expect(await opened).toBe("ok");
    expect(api.fetchDraft).toHaveBeenCalledTimes(2);
  });

  it("asks once when asked twice, and starts nothing once given up", async () => {
    const { session, api } = setUp();
    const answer = deferred<MobilePositionDraft>();
    api.fetchDraft.mockReturnValue(answer.promise);
    const both = [session.open("d-1"), session.open("d-1")];
    await tick();
    expect(api.fetchDraft).toHaveBeenCalledOnce();
    expect(session.leave()).toBe("none");
    answer.resolve(draftOf());
    expect(await Promise.all(both)).toEqual(["failed", "failed"]);
    expect(session.getState()).toBeNull();
  });
});

describe("publishing", () => {
  it("saves first, then publishes that revision and ends", async () => {
    const { session, api, drafts } = await setUpOpen();
    session.update({ title: "Final" });
    expect(await session.publish()).toEqual({ positionId: "p-1" });
    expect(api.saveDraft).toHaveBeenCalledOnce();
    expect(api.publishDraft).toHaveBeenCalledExactlyOnceWith(
      "puzzle",
      "d-1",
      4,
    );
    expect(session.getState()).toBeNull();
    expect(drafts).toHaveBeenCalledTimes(2);
  });

  it("publishes once for two taps", async () => {
    const { session, api } = await setUpOpen();
    await Promise.all([session.publish(), session.publish()]);
    expect(api.publishDraft).toHaveBeenCalledOnce();
  });

  it("sends nothing while the puzzle is not finished", async () => {
    const { session, api } = await setUpOpen();
    session.update({ title: " " });
    expect(await session.publish()).toEqual({ error: "titleRequired" });
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(api.publishDraft).not.toHaveBeenCalled();
  });

  it("does not publish content the server did not take", async () => {
    const { session, api } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({ error: "rateLimited" });
    session.update({ title: "Final" });
    expect(await session.publish()).toEqual({ error: "rateLimited" });
    expect(api.publishDraft).not.toHaveBeenCalled();
    expect(session.getState()?.payload.title).toBe("Final");
  });

  it("raises a conflict found while publishing", async () => {
    const { session, api } = await setUpOpen();
    api.publishDraft.mockResolvedValueOnce({
      error: "draftConflict",
      current: draftOf({ revision: 7 }),
    });
    expect(await session.publish()).toEqual({ error: "draftConflict" });
    expect(session.getState()?.sync).toBe("conflict");
    expect(await session.keepMine()).toBe(true);
    expect(api.saveDraft).toHaveBeenCalledWith("d-1", 7, payloadOf(FINISHED));
  });

  it("reads the draft again when tags are gone, and publishes without them next", async () => {
    const { session, api } = setUp();
    const tagged = payloadOf({ ...FINISHED, themeIds: ["t-1", "t-2"] });
    api.fetchDraft.mockResolvedValueOnce(draftOf({ payload: tagged }));
    await session.open("d-1");
    const cleaned = payloadOf({ ...FINISHED, themeIds: ["t-2"] });
    const references = { ...NO_DROPS, droppedThemeIds: ["t-1"] };
    api.fetchDraft.mockResolvedValueOnce(
      draftOf({ payload: cleaned, references }),
    );
    api.publishDraft.mockResolvedValueOnce({ error: "draftTagsChanged" });
    expect(await session.publish()).toEqual({ error: "draftTagsChanged" });
    expect(session.getState()).toMatchObject({ payload: cleaned, references });
    // The server's row still names the tag, so it has to be saved first.
    expect(await session.publish()).toEqual({ positionId: "p-1" });
    expect(api.saveDraft).toHaveBeenCalledExactlyOnceWith("d-1", 3, cleaned);
    expect(api.publishDraft).toHaveBeenLastCalledWith("puzzle", "d-1", 4);
  });

  it("goes on editing after any other refusal", async () => {
    const { session, api } = await setUpOpen();
    api.publishDraft.mockResolvedValueOnce({ error: "profileRequired" });
    expect(await session.publish()).toEqual({ error: "profileRequired" });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledOnce();
  });
});

describe("discarding", () => {
  it("deletes the draft with its device copy and ends", async () => {
    const { session, api, drafts, pending } = await setUpOpen();
    api.saveDraft.mockResolvedValueOnce({ error: "offline" });
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    expect(await session.discard()).toBeNull();
    expect(api.deleteDraft).toHaveBeenCalledExactlyOnceWith("d-1");
    expect(session.getState()).toBeNull();
    expect(await pending("d-1")).toBeNull();
    expect(drafts).toHaveBeenCalledOnce();
    await tick(RETRY_MS);
    expect(api.saveDraft).toHaveBeenCalledOnce();
  });

  it("deletes a draft whose creation is still under way", async () => {
    const { session, api } = setUp();
    const creating = deferred<ReturnType<typeof savedAs>>();
    api.createDraft.mockReturnValueOnce(creating.promise);
    await session.startNew();
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    const discarded = session.discard();
    creating.resolve(savedAs(1));
    expect(await discarded).toBeNull();
    expect(api.deleteDraft).toHaveBeenCalledWith("d-1");
  });

  it("leaves another new puzzle kept on the device alone", async () => {
    const { session, keep, pending } = setUp();
    await keep(null, null, payloadOf({ title: "Other" }));
    await session.open("d-1");
    await session.discard();
    expect((await pending(null))?.payload.title).toBe("Other");
  });

  it("goes on editing and saving when the draft could not be deleted", async () => {
    const { session, api } = await setUpOpen();
    api.deleteDraft.mockResolvedValueOnce("offline");
    session.update({ title: "A" });
    expect(await session.discard()).toBe("offline");
    expect(session.getState()?.payload.title).toBe("A");
    await tick(DEBOUNCE_MS);
    expect(api.saveDraft).toHaveBeenCalledOnce();
  });
});

describe("leaving", () => {
  it("says none when nothing was being edited", () => {
    expect(setUp().session.leave()).toBe("none");
  });

  it("says empty when nothing was entered, and keeps nothing", async () => {
    const { session, api, keep, pending } = setUp();
    api.createDraft.mockResolvedValueOnce({ error: "offline" });
    await keep(null, null, payloadOf({ title: "Kept" }));
    await session.startNew();
    await tick();
    session.update({ title: "" });
    expect(session.leave()).toBe("empty");
    await tick(RETRY_MS);
    expect(api.createDraft).toHaveBeenCalledOnce();
    expect(await pending(null)).toBeNull();
  });

  it("says draft and finishes the save after the session has ended", async () => {
    const { session, api, drafts, pending } = setUp();
    const creating = deferred<ReturnType<typeof savedAs>>();
    api.createDraft.mockReturnValueOnce(creating.promise);
    await session.startNew();
    session.update({ title: "A" });
    expect(session.leave()).toBe("draft");
    expect(session.getState()).toBeNull();
    await tick();
    expect((await pending(null))?.payload.title).toBe("A");
    creating.resolve(savedAs(1));
    await tick();
    expect(session.getState()).toBeNull();
    expect(await pending(null)).toBeNull();
    expect(drafts).toHaveBeenCalledOnce();
  });

  it("sends the changes made during a save as well", async () => {
    const { session, api } = await setUpOpen();
    const first = deferred<ReturnType<typeof savedAs>>();
    api.saveDraft.mockReturnValueOnce(first.promise);
    session.update({ title: "A" });
    await tick(DEBOUNCE_MS);
    session.update({ title: "AB" });
    expect(session.leave()).toBe("draft");
    first.resolve(savedAs(4));
    await tick();
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      "d-1",
      4,
      payloadOf({ ...FINISHED, title: "AB" }),
    );
  });

  it("leaves the content on the device when that last save fails", async () => {
    const { session, api, pending } = await setUpOpen();
    api.saveDraft.mockResolvedValue({ error: "offline" });
    session.update({ title: "A" });
    expect(session.leave()).toBe("draft");
    await tick(RETRY_MS * 2);
    expect(api.saveDraft).toHaveBeenCalledOnce();
    expect((await pending("d-1"))?.payload.title).toBe("A");
  });

  it("sends nothing when everything is saved", async () => {
    const { session, api } = await setUpOpen();
    expect(session.leave()).toBe("draft");
    await tick(RETRY_MS);
    expect(api.saveDraft).not.toHaveBeenCalled();
  });
});

describe("a position-memory problem", () => {
  const TO_REMEMBER = { fen: STARTING_FEN, title: "Open game" };

  it("is saved and published as one, without a solution", async () => {
    const { session, api } = setUp("memory");
    await session.startNew();
    expect(session.getState()?.kind).toBe("memory");
    session.update(TO_REMEMBER);
    expect(await session.publish()).toEqual({ positionId: "p-1" });
    expect(api.createDraft).toHaveBeenCalledExactlyOnceWith(
      "memory",
      payloadOf(TO_REMEMBER),
      expect.any(String),
    );
    expect(api.publishDraft).toHaveBeenCalledExactlyOnceWith(
      "memory",
      "d-1",
      1,
    );
  });

  it("does not open a puzzle's draft, nor a puzzle one of its", async () => {
    const memory = setUp("memory");
    memory.api.fetchDraft.mockResolvedValue(draftOf({ kind: "puzzle" }));
    expect(await memory.session.open("d-1")).toBe("wrongKind");
    const puzzle = setUp("puzzle");
    puzzle.api.fetchDraft.mockResolvedValue(draftOf({ kind: "memory" }));
    expect(await puzzle.session.open("d-1")).toBe("wrongKind");
  });

  it("keeps its unsent content apart from a puzzle's on one device", async () => {
    const device = new Map<string, string>();
    const puzzle = setUp("puzzle", device);
    const memory = setUp("memory", device);
    for (const { api } of [puzzle, memory]) {
      api.createDraft.mockResolvedValue({ error: "offline" });
    }
    await puzzle.session.startNew();
    puzzle.session.update({ title: "To solve" });
    puzzle.session.leave();
    await tick();
    await memory.session.startNew();
    expect(memory.session.getState()?.payload).toEqual(payloadOf());
    memory.session.update({ title: "To remember" });
    memory.session.leave();
    await tick();

    expect((await puzzle.pending(null))?.payload.title).toBe("To solve");
    expect((await memory.pending(null))?.payload.title).toBe("To remember");
    await puzzle.session.startNew();
    await memory.session.startNew();
    expect(puzzle.session.getState()?.payload.title).toBe("To solve");
    expect(memory.session.getState()?.payload.title).toBe("To remember");
  });
});
