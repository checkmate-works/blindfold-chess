import { act, renderHook } from "@testing-library/react";
import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import type { MobileProblemEditSource } from "@blindfold-chess/features/mobile-api";
import {
  emptyPositionDraftPayload,
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS as DEBOUNCE_MS,
  type PositionDraftKind,
} from "@blindfold-chess/features/position-draft";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createComposeSession,
  type ComposeSessionDeps,
} from "./compose-session";
import {
  combineSessions,
  createEditSession,
  type EditSessionDeps,
} from "./edit-session";
import { markProblemChanged, useProblemRevision } from "./problem-changes";

const source: MobileProblemEditSource = {
  id: "p-1",
  fen: STARTING_FEN,
  title: "Open game",
  description: "Take the centre.",
  solution: [{ san: "e4", note: "Best by test" }],
  themeIds: ["t-1", "t-2"],
  chunkIds: ["c-1"],
};

/** What the session holds for {@link source}. */
const payload = {
  version: 1,
  fen: source.fen,
  title: source.title,
  description: source.description,
  solution: source.solution,
  themeIds: source.themeIds,
  chunkIds: source.chunkIds,
  forkedFromId: null,
};

const updatedAt = "2026-12-01T00:00:00.000Z";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function setUp(kind: PositionDraftKind = "puzzle") {
  const api = {
    fetchProblemEditSource: vi.fn<EditSessionDeps["fetchProblemEditSource"]>(
      async (_kind, id) => ({ ...source, id }),
    ),
    updateProblem: vi.fn<EditSessionDeps["updateProblem"]>(
      async (_kind, id) => ({ id }),
    ),
  };
  const saved = vi.fn();
  const drafts = {
    fetchDraft: vi.fn<ComposeSessionDeps["fetchDraft"]>(async () => ({
      id: "d-1",
      kind,
      revision: 3,
      payloadVersion: 1,
      payload: { ...emptyPositionDraftPayload(), title: "A draft" },
      updatedAt,
      references: null,
    })),
    createDraft: vi.fn<ComposeSessionDeps["createDraft"]>(
      async (_k, _p, id) => ({
        id,
        revision: 1,
        updatedAt,
      }),
    ),
    saveDraft: vi.fn<ComposeSessionDeps["saveDraft"]>(async (id, base) => ({
      id,
      revision: base + 1,
      updatedAt,
    })),
    deleteDraft: vi.fn<ComposeSessionDeps["deleteDraft"]>(async () => null),
    publishDraft: vi.fn<ComposeSessionDeps["publishDraft"]>(async () => ({
      positionId: "p-9",
    })),
  };
  const storage = {
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
  };
  const session = combineSessions(
    createComposeSession(kind, {
      ...drafts,
      storage,
      now: Date.now,
      newId: () => "n-1",
    }),
    createEditSession(kind, { ...api, saved }),
  );
  return { session, api, saved, drafts, storage };
}

/** A session editing the published problem `p-1`. */
async function setUpOpen(kind: PositionDraftKind = "puzzle") {
  const t = setUp(kind);
  expect(await t.session.openPublished("p-1")).toBe("ok");
  return t;
}

const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("opening a published problem", () => {
  it("shows its content unchanged, from the side to move", async () => {
    const { session, api } = setUp();
    const fen = "4k3/8/8/8/8/8/8/R3K3 b - - 0 1";
    api.fetchProblemEditSource.mockResolvedValue({ ...source, fen });
    expect(await session.openPublished("p-1")).toBe("ok");
    expect(api.fetchProblemEditSource).toHaveBeenCalledExactlyOnceWith(
      "puzzle",
      "p-1",
    );
    expect(session.getState()).toEqual({
      kind: "puzzle",
      payload: { ...payload, fen },
      link: null,
      sync: "idle",
      errorCode: null,
      conflict: null,
      references: null,
      flipped: true,
      target: { positionId: "p-1", changed: false },
    });
  });

  it.each([
    ["notFound", "notFound"],
    ["signedOut", "signedOut"],
    ["offline", "offline"],
    ["unavailable", "failed"],
    ["serverError", "failed"],
  ] as const)("starts nothing on %s: %s", async (error, result) => {
    const { session, api } = setUp();
    api.fetchProblemEditSource.mockResolvedValue({ error });
    expect(await session.openPublished("p-1")).toBe(result);
    expect(session.getState()).toBeNull();
  });

  it("reads once when asked twice for the same problem", async () => {
    const { session, api } = setUp();
    const both = [session.openPublished("p-1"), session.openPublished("p-1")];
    expect(await Promise.all(both)).toEqual(["ok", "ok"]);
    expect(api.fetchProblemEditSource).toHaveBeenCalledOnce();
  });

  it("starts nothing when left before the answer", async () => {
    const { session, api } = setUp();
    const reading = deferred<MobileProblemEditSource>();
    api.fetchProblemEditSource.mockReturnValueOnce(reading.promise);
    const opened = session.openPublished("p-1");
    await tick();
    expect(session.leave()).toBe("none");
    reading.resolve(source);
    expect(await opened).toBe("failed");
    expect(session.getState()).toBeNull();
  });

  it("keeps the problem opened last when the earlier answer comes late", async () => {
    const { session, api } = setUp();
    const reading = deferred<MobileProblemEditSource>();
    api.fetchProblemEditSource.mockReturnValueOnce(reading.promise);
    const first = session.openPublished("p-1");
    await tick();
    expect(await session.openPublished("p-2")).toBe("ok");
    reading.resolve(source);
    expect(await first).toBe("failed");
    expect(session.getState()?.target?.positionId).toBe("p-2");
  });
});

describe("changing a published problem", () => {
  it("counts as changed until the content is what it was", async () => {
    const { session } = await setUpOpen();
    const listener = vi.fn();
    session.subscribe(listener);
    session.update({ title: "Another" });
    expect(session.getState()).toMatchObject({
      payload: { title: "Another" },
      target: { positionId: "p-1", changed: true },
    });
    expect(listener).toHaveBeenCalledOnce();
    session.update({ title: source.title });
    expect(session.getState()?.target?.changed).toBe(false);
  });

  it("is not changed by turning the board or by the order of the tags", async () => {
    const { session } = await setUpOpen();
    session.setFlipped(true);
    session.update({ themeIds: ["t-2", "t-1"] });
    expect(session.getState()).toMatchObject({
      flipped: true,
      payload: { themeIds: ["t-2", "t-1"] },
      target: { changed: false },
    });
  });

  describe("whose move counters are not the form's 0 1", () => {
    const board = "r3k3/8/8/8/8/8/4P3/4K2R";
    const original = `${board} w Kq - 12 34`;

    async function setUpCounters() {
      const t = setUp();
      t.api.fetchProblemEditSource.mockResolvedValue({
        ...source,
        fen: original,
        solution: [{ san: "e4", note: "" }],
      });
      await t.session.openPublished("p-1");
      const changedBy = (fen: string) => {
        t.session.update({ fen });
        return t.session.getState()?.target?.changed;
      };
      return { ...t, changedBy };
    }

    it("is not changed by the counters alone", async () => {
      const { changedBy } = await setUpCounters();
      expect(changedBy(`${board} w Kq - 0 1`)).toBe(false);
    });

    it("is changed by moving a piece until it is put back", async () => {
      const { changedBy } = await setUpCounters();
      expect(changedBy("r3k3/8/8/8/8/4P3/8/4K2R w Kq - 0 1")).toBe(true);
      expect(changedBy(`${board} w Kq - 0 1`)).toBe(false);
    });

    it.each([
      ["the side to move", `${board} b Kq - 12 34`],
      ["the castling rights", `${board} w K - 12 34`],
      ["an emptied board", ""],
    ])("is changed by %s", async (_what, fen) => {
      const { changedBy } = await setUpCounters();
      expect(changedBy(fen)).toBe(true);
    });

    it("sends the original counters when the position was not touched", async () => {
      const { session, api } = await setUpCounters();
      session.update({ title: "Another" });
      await session.publish();
      expect(api.updateProblem).toHaveBeenCalledExactlyOnceWith(
        "puzzle",
        "p-1",
        expect.objectContaining({ fen: original }),
      );
    });
  });

  it("is never saved as a draft or kept on the device", async () => {
    const { session, api, drafts, storage } = await setUpOpen();
    session.update({ title: "Another" });
    await tick(DEBOUNCE_MS * 2);
    session.persistNow();
    session.useServer();
    expect(await session.flush()).toBe(true);
    await session.keepMine();
    await tick(DEBOUNCE_MS * 2);
    expect(session.getState()?.payload.title).toBe("Another");
    expect(session.leave()).toBe("none");
    await tick(DEBOUNCE_MS * 2);
    expect(session.getState()).toBeNull();
    expect(drafts.createDraft).not.toHaveBeenCalled();
    expect(drafts.saveDraft).not.toHaveBeenCalled();
    expect(storage.set).not.toHaveBeenCalled();
    expect(api.updateProblem).not.toHaveBeenCalled();
  });

  it("is dropped by discard, which deletes nothing", async () => {
    const { session, drafts, api } = await setUpOpen();
    session.update({ title: "Another" });
    expect(await session.discard()).toBeNull();
    expect(session.getState()).toBeNull();
    expect(drafts.deleteDraft).not.toHaveBeenCalled();
    expect(api.updateProblem).not.toHaveBeenCalled();
  });
});

describe("saving a published problem", () => {
  const content = {
    fen: source.fen,
    title: "Another",
    description: source.description,
    solution: source.solution,
  };

  it("sends the content, ends the session and says that it was saved", async () => {
    const { session, api, saved, drafts } = await setUpOpen();
    session.update({ title: "Another" });
    expect(await session.publish()).toEqual({ positionId: "p-1" });
    expect(api.updateProblem).toHaveBeenCalledExactlyOnceWith(
      "puzzle",
      "p-1",
      content,
    );
    expect(session.getState()).toBeNull();
    expect(saved).toHaveBeenCalledExactlyOnceWith("p-1");
    expect(drafts.publishDraft).not.toHaveBeenCalled();
  });

  it.each([
    [{ themeIds: ["t-1"] }, { themeIds: ["t-1"] }],
    [{ chunkIds: [] }, { chunkIds: [] }],
    [
      { themeIds: [], chunkIds: ["c-1", "c-2"] },
      { themeIds: [], chunkIds: ["c-1", "c-2"] },
    ],
    [{ themeIds: ["t-2", "t-1"], chunkIds: ["c-1"] }, {}],
  ])(
    "sends only the tag lists the author changed, so that tags accepted meanwhile stay: %o",
    async (changes, sent) => {
      const { session, api } = await setUpOpen();
      session.update({ title: "Another", ...changes });
      await session.publish();
      expect(api.updateProblem).toHaveBeenCalledExactlyOnceWith(
        "puzzle",
        "p-1",
        { ...content, ...sent },
      );
    },
  );

  it("sends no solution for a position to remember", async () => {
    const { session, api } = setUp("memory");
    api.fetchProblemEditSource.mockResolvedValue({ ...source, solution: [] });
    await session.openPublished("p-1");
    session.update({ title: "Another" });
    await session.publish();
    expect(api.updateProblem).toHaveBeenCalledExactlyOnceWith("memory", "p-1", {
      fen: source.fen,
      title: "Another",
      description: source.description,
    });
  });

  it("sends nothing that could not be published", async () => {
    const { session, api } = await setUpOpen();
    session.update({ title: " " });
    expect(await session.publish()).toEqual({ error: "titleRequired" });
    expect(api.updateProblem).not.toHaveBeenCalled();
    expect(session.getState()?.payload.title).toBe(" ");
  });

  it("keeps the session when it fails, and can be tried again", async () => {
    const { session, api, saved } = await setUpOpen();
    session.update({ title: "Another" });
    api.updateProblem.mockResolvedValueOnce({ error: "offline" });
    expect(await session.publish()).toEqual({ error: "offline" });
    expect(session.getState()).toMatchObject({
      payload: { title: "Another" },
      target: { positionId: "p-1", changed: true },
    });
    expect(saved).not.toHaveBeenCalled();
    expect(await session.publish()).toEqual({ positionId: "p-1" });
  });

  it("sends one request for a second tap", async () => {
    const { session, api, saved } = await setUpOpen();
    const both = [session.publish(), session.publish()];
    expect(await Promise.all(both)).toEqual([
      { positionId: "p-1" },
      { positionId: "p-1" },
    ]);
    expect(api.updateProblem).toHaveBeenCalledOnce();
    expect(saved).toHaveBeenCalledOnce();
  });

  it("left meanwhile, still says so and does not end the next session", async () => {
    const { session, api, saved } = await setUpOpen();
    const sending = deferred<{ id: string }>();
    api.updateProblem.mockReturnValueOnce(sending.promise);
    const published = session.publish();
    session.leave();
    await session.openPublished("p-2");
    sending.resolve({ id: "p-1" });
    expect(await published).toEqual({ positionId: "p-1" });
    expect(saved).toHaveBeenCalledExactlyOnceWith("p-1");
    expect(session.getState()?.target?.positionId).toBe("p-2");
  });

  it("is through before the same problem is read again", async () => {
    const { session, api } = await setUpOpen();
    const sending = deferred<{ id: string }>();
    api.updateProblem.mockReturnValueOnce(sending.promise);
    void session.publish();
    session.leave();
    const opened = session.openPublished("p-1");
    await tick();
    expect(api.fetchProblemEditSource).toHaveBeenCalledOnce();
    sending.resolve({ id: "p-1" });
    expect(await opened).toBe("ok");
    expect(api.fetchProblemEditSource).toHaveBeenCalledTimes(2);
  });
});

describe("a draft and a published problem of one kind", () => {
  it("leaves the draft, saving it, when a published problem is opened", async () => {
    const { session, drafts } = setUp();
    await session.open("d-1");
    session.update({ title: "Unsaved" });
    expect(await session.openPublished("p-1")).toBe("ok");
    expect(drafts.saveDraft).toHaveBeenCalledExactlyOnceWith("d-1", 3, {
      ...emptyPositionDraftPayload(),
      title: "Unsaved",
    });
    expect(session.getState()?.payload.title).toBe(source.title);
  });

  it.each([
    ["a new problem", ""],
    ["a draft", "A draft"],
  ])("drops the edit when %s is started", async (_name, title) => {
    const { session, api, drafts } = await setUpOpen();
    session.update({ title: "Another" });
    if (title === "") await session.startNew();
    else await session.open("d-1");
    expect(session.getState()).toMatchObject({
      payload: { title },
      target: null,
    });
    expect(api.updateProblem).not.toHaveBeenCalled();
    session.update({ title: "Draft again" });
    await tick(DEBOUNCE_MS);
    expect(
      drafts.createDraft.mock.calls.length + drafts.saveDraft.mock.calls.length,
    ).toBe(1);
  });

  it("tells one subscriber about both until it stops listening", async () => {
    const { session } = setUp();
    const listener = vi.fn();
    const stop = session.subscribe(listener);
    await session.startNew();
    expect(listener).toHaveBeenCalledTimes(1);
    await session.openPublished("p-1");
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    session.leave();
    expect(listener).toHaveBeenCalledTimes(3);
  });
});

describe("the revision of a problem", () => {
  it("goes up with each change of that problem only", () => {
    const { result } = renderHook(() => useProblemRevision("r-1"));
    expect(result.current).toBe(0);
    act(() => markProblemChanged("r-1"));
    act(() => markProblemChanged("r-2"));
    expect(result.current).toBe(1);
    act(() => markProblemChanged("r-1"));
    expect(result.current).toBe(2);
  });
});
