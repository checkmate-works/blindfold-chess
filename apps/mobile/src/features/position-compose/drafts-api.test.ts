import { emptyPositionDraftPayload } from "@blindfold-chess/features/position-draft";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client", () => ({ callMobileApi: vi.fn() }));

import {
  captivePortalResponse,
  jsonResponse as json,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  createDraft,
  deleteDraft,
  fetchDraft,
  fetchDrafts,
  publishDraft,
  saveDraft,
} from "./drafts-api";

const api = vi.mocked(callMobileApi);

const payload = { ...emptyPositionDraftPayload(), title: "Fork" };
const updatedAt = "2026-12-01T00:00:00.000Z";
const summary = {
  id: "d-1",
  kind: "puzzle",
  title: "Fork",
  fen: null,
  revision: 2,
  updatedAt,
  readable: true,
  unreadableReason: null,
};
const draft = {
  id: "d-1",
  kind: "puzzle",
  revision: 3,
  payloadVersion: 1,
  payload,
  updatedAt,
  references: { droppedThemeIds: [], droppedChunkIds: [], forkSource: "none" },
};
const saved = { id: "d-1", revision: 4, updatedAt };

beforeEach(() => {
  api.mockReset();
});

describe("fetchDrafts", () => {
  it("returns the drafts of every kind with the limit", async () => {
    const memory = { ...summary, id: "d-2", kind: "memory" };
    api.mockResolvedValue(json({ drafts: [summary, memory], limit: 20 }));
    expect(await fetchDrafts()).toEqual({
      drafts: [summary, memory],
      limit: 20,
    });
    expect(api).toHaveBeenCalledWith("/position-drafts", undefined);
  });

  it("leaves out a row it cannot draw without failing the list", async () => {
    api.mockResolvedValue(
      json({ drafts: [{ ...summary, kind: "study" }, summary], limit: 20 }),
    );
    expect(await fetchDrafts()).toEqual({ drafts: [summary], limit: 20 });
  });

  it("does not take a 200 from something else for the list", async () => {
    api.mockResolvedValueOnce(captivePortalResponse());
    expect(await fetchDrafts()).toEqual({ error: "serverError" });
    api.mockResolvedValueOnce(json({ drafts: [] }));
    expect(await fetchDrafts()).toEqual({ error: "serverError" });
  });
});

describe("the error of a failed call", () => {
  it.each(["signedOut", "offline", "unavailable"] as const)(
    "is %s when there was no response for that reason",
    async (failure) => {
      api.mockResolvedValue(failure);
      expect(await fetchDrafts()).toEqual({ error: failure });
      expect(await saveDraft("d-1", 3, payload)).toEqual({ error: failure });
      expect(await deleteDraft("d-1")).toBe(failure);
    },
  );

  it("is the name in the body, or serverError without one", async () => {
    api.mockResolvedValueOnce(json({ error: "draftLimitReached" }, 409));
    expect(await createDraft("puzzle", payload, "n-1")).toEqual({
      error: "draftLimitReached",
    });
    api.mockResolvedValueOnce(json({ error: { code: "500" } }, 500));
    expect(await createDraft("puzzle", payload, "n-1")).toEqual({
      error: "serverError",
    });
    api.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    expect(await createDraft("puzzle", payload, "n-1")).toEqual({
      error: "serverError",
    });
  });

  it("is returned rather than thrown when the call itself throws", async () => {
    api.mockRejectedValue(new Error("storage"));
    expect(await fetchDraft("d-1")).toEqual({ error: "serverError" });
  });
});

describe("fetchDraft", () => {
  it("returns the draft with its payload unread", async () => {
    const newer = { ...draft, payload: { version: 9 }, references: null };
    api.mockResolvedValue(json(newer));
    expect(await fetchDraft("d/1")).toEqual(newer);
    expect(api).toHaveBeenCalledWith("/position-drafts/d%2F1", undefined);
  });

  it("answers notFound for a 404 and refuses a wrong shape", async () => {
    api.mockResolvedValueOnce(new Response("", { status: 404 }));
    expect(await fetchDraft("d-1")).toEqual({ error: "notFound" });
    api.mockResolvedValueOnce(json({ ...draft, references: {} }));
    expect(await fetchDraft("d-1")).toEqual({ error: "serverError" });
  });
});

describe("createDraft and saveDraft", () => {
  it.each(["puzzle", "memory"] as const)("creates a %s draft", async (kind) => {
    api.mockResolvedValue(json(saved, 201));
    expect(await createDraft(kind, payload, "n-1")).toEqual(saved);
    expect(api).toHaveBeenCalledWith("/position-drafts", {
      method: "POST",
      body: { id: "n-1", kind, payload },
    });
  });

  it("saves on top of the base revision", async () => {
    api.mockResolvedValue(json(saved));
    expect(await saveDraft("d-1", 3, payload)).toEqual(saved);
    expect(api).toHaveBeenCalledWith("/position-drafts/d-1", {
      method: "PUT",
      body: { baseRevision: 3, payload },
    });
  });

  it("carries the server's copy of a conflict", async () => {
    api.mockResolvedValueOnce(
      json({ error: "draftConflict", current: draft }, 409),
    );
    expect(await saveDraft("d-1", 2, payload)).toEqual({
      error: "draftConflict",
      current: draft,
    });
    api.mockResolvedValueOnce(json({ error: "draftConflict" }, 409));
    expect(await saveDraft("d-1", 2, payload)).toEqual({
      error: "serverError",
    });
  });

  it("does not take a 2xx without a revision for a save", async () => {
    api.mockResolvedValue(json({ id: "d-1" }));
    expect(await saveDraft("d-1", 3, payload)).toEqual({
      error: "serverError",
    });
  });
});

describe("deleteDraft", () => {
  it("counts a draft that is already gone as deleted", async () => {
    api.mockResolvedValueOnce(json({ success: true }));
    expect(await deleteDraft("d-1")).toBeNull();
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    expect(await deleteDraft("d-1")).toBeNull();
    api.mockResolvedValueOnce(json({ error: "rateLimited" }, 429));
    expect(await deleteDraft("d-1")).toBe("rateLimited");
  });

  it("names the only revision to delete", async () => {
    api.mockResolvedValue(json({ success: true }));
    await deleteDraft("d-1", 1);
    expect(api.mock.lastCall![0]).toMatch(/\/d-1\?revision=1$/);
    await deleteDraft("d-1");
    expect(api.mock.lastCall![0]).toMatch(/\/d-1$/);
  });
});

describe("publishDraft", () => {
  it.each(["puzzle", "memory"] as const)(
    "publishes the revision as a %s",
    async (kind) => {
      api.mockResolvedValue(json({ positionId: "p-1", kind }, 201));
      expect(await publishDraft(kind, "d-1", 4)).toEqual({ positionId: "p-1" });
      expect(api).toHaveBeenCalledWith("/position-drafts/d-1/publish", {
        method: "POST",
        body: { kind, baseRevision: 4 },
      });
    },
  );

  it("tells a conflict from any other refusal", async () => {
    api.mockResolvedValueOnce(
      json({ error: "draftConflict", current: draft }, 409),
    );
    expect(await publishDraft("puzzle", "d-1", 2)).toEqual({
      error: "draftConflict",
      current: draft,
    });
    api.mockResolvedValueOnce(json({ error: "draftTagsChanged" }, 422));
    expect(await publishDraft("puzzle", "d-1", 3)).toEqual({
      error: "draftTagsChanged",
    });
    api.mockResolvedValueOnce(json({}, 201));
    expect(await publishDraft("puzzle", "d-1", 3)).toEqual({
      error: "serverError",
    });
  });
});
