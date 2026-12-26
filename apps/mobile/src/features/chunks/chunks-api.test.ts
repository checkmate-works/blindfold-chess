import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// The readers of an error body stay real: what a refusal means is its code.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));
// A linked game's reader lives beside the web's address, whose module loads
// native modules.
vi.mock("../../lib/web-pages", () => ({
  WEB_ORIGIN: "https://www.blindfold-chess.online",
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  asBoardAnnotations,
  asChunkDetail,
  asChunkEditRequest,
  asChunkSummary,
  chunkCommentTopic,
  chunkDraftProblem,
  chunkErrorField,
  chunkErrorKey,
  createChunk,
  currentChunkSlug,
  deleteChunk,
  editRequestProblem,
  editRequestSubmitOf,
  fetchChunk,
  fetchChunkEditRequests,
  fetchChunkSlugAvailable,
  fetchChunks,
  fetchLikedChunks,
  fetchOwnChunks,
  publishChunk,
  resetChunkRenamesForTests,
  resolveChunkEditRequest,
  submitChunkEditRequest,
  updateChunk,
  type ChunkDraft,
} from "./chunks-api";

const api = vi.mocked(callMobileApi);

const author = {
  userId: "u-bob",
  username: "bob",
  displayName: "Bob",
  avatarUrl: null,
};
const chunk = {
  id: "c-1",
  slug: "rook-battery",
  title: "Rook battery",
  description: "Two rooks on one file.",
  representativeFen: "8/8/8/8/8/8/8/R3R3 w - - 0 1",
  annotations: {
    arrows: [{ from: "a1", to: "a8", color: "green" }],
    circles: [{ square: "e1", color: "red" }],
  },
  status: "draft",
  createdAt: "2026-12-01T00:00:00.000Z",
  likeCount: 2,
  liked: false,
  author,
  self: false,
  checked: true,
};
const own = { ...chunk, id: "c-2", slug: "mine", author: null, self: true };
const draft: ChunkDraft = {
  title: " Rook battery ",
  slug: "rook-battery",
  description: "",
  representativeFen: chunk.representativeFen,
  annotations: { arrows: [], circles: [{ square: "e4", color: "blue" }] },
  feedbackTopics: ["title"],
};
const refusal = (code: string, status: number) => json({ error: code }, status);

beforeEach(() => {
  api.mockReset();
  resetChunkRenamesForTests();
});

describe("a chunk of an answer", () => {
  it("is rebuilt from the fields the app draws", () => {
    expect(asChunkSummary({ ...chunk, secret: "x" })).toEqual(chunk);
  });

  it("is dropped when another member's has no author to name", () => {
    expect(asChunkSummary({ ...chunk, author: null })).toBeNull();
    expect(asChunkSummary({ ...chunk, author: { userId: "u" } })).toBeNull();
  });

  it("carries no author on the viewer's own, even when one is sent", () => {
    expect(asChunkSummary({ ...own, author })?.author).toBeNull();
  });

  it("keeps the viewer's own unchecked, and reads another member's as checked", () => {
    expect(asChunkSummary({ ...own, checked: false })?.checked).toBe(false);
    expect(asChunkSummary({ ...chunk, checked: false })?.checked).toBe(true);
  });

  it.each([
    ["a status of a later version", { status: "archived" }],
    ["no title", { title: undefined }],
    ["a description that is not text", { description: 3 }],
    ["a negative like count", { likeCount: -1 }],
    ["no board", { representativeFen: null }],
  ])("is dropped with %s", (_what, change) => {
    expect(asChunkSummary({ ...chunk, ...change })).toBeNull();
  });
});

describe("the board's marks", () => {
  it("leaves out a mark off the board or of an unknown colour", () => {
    expect(
      asBoardAnnotations({
        arrows: [
          { from: "a1", to: "a8", color: "green" },
          { from: "a1", to: "i9", color: "green" },
          { from: "a1", to: "a8", color: "purple" },
          "arrow",
        ],
        circles: [
          { square: "e4", color: "blue" },
          { square: "z1", color: "blue" },
        ],
      }),
    ).toEqual({
      arrows: [{ from: "a1", to: "a8", color: "green" }],
      circles: [{ square: "e4", color: "blue" }],
    });
  });

  it("is no marks when the field is missing", () => {
    expect(asBoardAnnotations(undefined)).toEqual({ arrows: [], circles: [] });
  });
});

describe("a chunk's page", () => {
  it("keeps the linked problems and topics it can draw, and counts none when none is sent", () => {
    const detail = asChunkDetail({
      ...chunk,
      feedbackTopics: ["description", "tone", "title"],
      problems: [
        { id: "p1", kind: "puzzle", title: "Mate", fen: "8/8 w" },
        { id: "p2", kind: "study", title: "Later kind", fen: "8/8 w" },
        { id: "p3", kind: "memoryPosition", title: "Recall" },
      ],
      games: [{ id: "g1" }],
    });
    expect(detail).toMatchObject({
      feedbackTopics: ["title", "description"],
      problems: [{ id: "p1", kind: "puzzle", title: "Mate", fen: "8/8 w" }],
      games: [],
      pendingEditRequestCount: 0,
    });
  });

  it("is read in the app's language, and is not found when the server will not show it", async () => {
    api.mockResolvedValue(
      json({
        ...chunk,
        feedbackTopics: [],
        problems: [],
        games: [],
        pendingEditRequestCount: 1,
      }),
    );
    await expect(fetchChunk("rook battery", "pt-BR")).resolves.toMatchObject({
      slug: "rook-battery",
      pendingEditRequestCount: 1,
    });
    expect(api.mock.calls[0]?.[0]).toBe("/chunks/rook%20battery?locale=pt-BR");

    api.mockResolvedValue(refusal("notFound", 404));
    await expect(fetchChunk("gone", "en")).resolves.toBe("notFound");
    api.mockResolvedValue(refusal("serverError", 500));
    await expect(fetchChunk("gone", "en")).resolves.toBe("failed");
  });
});

describe("the lists", () => {
  it.each([
    [() => fetchChunks("draft", 2), "/chunks?status=draft&page=2"],
    [() => fetchOwnChunks(2), "/chunks/mine?page=2"],
    [() => fetchLikedChunks(2), "/chunks/liked?page=2"],
  ])(
    "are read a page at a time, less a malformed chunk",
    async (read, path) => {
      api.mockResolvedValue(
        json({ chunks: [chunk, { id: "c-9" }], page: 2, hasMore: true }),
      );
      await expect(read()).resolves.toEqual({
        problems: [chunk],
        page: 2,
        hasMore: true,
      });
      expect(api.mock.calls[0]?.[0]).toBe(path);
    },
  );

  it("fail when the answer is not a page or the server refuses", async () => {
    api.mockResolvedValue(json({ chunks: [chunk] }));
    await expect(fetchOwnChunks(1)).resolves.toBe("failed");
    api.mockResolvedValue(refusal("profileRequired", 403));
    await expect(fetchChunks("all", 1)).resolves.toBe("failed");
  });
});

describe("a draft's problems", () => {
  it.each([
    [{ title: "  " }, false, "titleRequired"],
    [{ title: "x".repeat(256) }, false, "titleTooLong"],
    [{ slug: "" }, false, "slugRequired"],
    [{ slug: "x".repeat(51) }, false, "slugTooLong"],
    [{ slug: "Rook_Battery" }, false, "slugInvalid"],
    [{ slug: "rook--battery" }, false, "slugInvalid"],
    [{ description: "x".repeat(5001) }, false, "descriptionTooLong"],
    [{}, true, "descriptionRequired"],
    [{}, false, null],
    [{ description: "Two rooks." }, true, null],
  ] as const)("%o, publishing %s → %s", (change, publishing, problem) => {
    expect(chunkDraftProblem({ ...draft, ...change }, publishing)).toBe(
      problem,
    );
  });
});

describe("writing a chunk", () => {
  it("creates it trimmed, open to suggestions or published, with the marks drawn on its board", async () => {
    api.mockResolvedValue(json({ id: "c-1", slug: "rook-battery" }, 201));
    await expect(createChunk(draft, false)).resolves.toEqual({
      id: "c-1",
      slug: "rook-battery",
    });
    expect(api).toHaveBeenLastCalledWith("/chunks", {
      method: "POST",
      body: {
        title: "Rook battery",
        slug: "rook-battery",
        description: null,
        representativeFen: chunk.representativeFen,
        annotations: draft.annotations,
        feedbackTopics: ["title"],
        status: "draft",
      },
    });
    await createChunk({ ...draft, description: " Two rooks. " }, true);
    expect(api.mock.lastCall?.[1]).toMatchObject({
      body: { description: "Two rooks.", status: "published" },
    });
  });

  it("hands back the server's refusal", async () => {
    api.mockResolvedValue(refusal("slugTaken", 409));
    await expect(createChunk(draft, false)).resolves.toEqual({
      error: "slugTaken",
    });
  });

  it("saves an edit without a status or untouched marks, and follows a rename", async () => {
    api.mockResolvedValue(json({ id: "c-1", slug: "rook-pair" }));
    await expect(
      updateChunk(
        "rook-battery",
        { ...draft, slug: "rook-pair" },
        draft.annotations,
      ),
    ).resolves.toEqual({ id: "c-1", slug: "rook-pair" });
    const [path, init] = api.mock.lastCall ?? [];
    expect(path).toBe("/chunks/rook-battery");
    expect(init).toMatchObject({ method: "PATCH" });
    expect(init?.body).not.toHaveProperty("status");
    expect(init?.body).not.toHaveProperty("annotations");
    expect(currentChunkSlug("rook-battery")).toBe("rook-pair");
    expect(currentChunkSlug("other")).toBe("other");

    api.mockResolvedValue(json({ id: "c-1", slug: "rook-battery" }));
    await updateChunk("rook-pair", draft, draft.annotations);
    expect(currentChunkSlug("rook-pair")).toBe("rook-battery");
    expect(currentChunkSlug("rook-battery")).toBe("rook-battery");
  });

  it("sends the marks of an edit that changed them, down to none", async () => {
    api.mockResolvedValue(json({ id: "c-1", slug: "rook-battery" }));
    const none = { arrows: [], circles: [] };
    await updateChunk(
      "rook-battery",
      { ...draft, annotations: none },
      draft.annotations,
    );
    expect(api.mock.lastCall?.[1]?.body).toMatchObject({ annotations: none });
  });

  it("keeps the slug a page was opened with when the save is refused", async () => {
    api.mockResolvedValue(refusal("cannotEditPublished", 409));
    await updateChunk(
      "rook-battery",
      { ...draft, slug: "rook-pair" },
      draft.annotations,
    );
    expect(currentChunkSlug("rook-battery")).toBe("rook-battery");
  });

  it("publishes and deletes, a chunk already gone counting as deleted", async () => {
    api.mockResolvedValue(json({ ok: true }));
    await expect(publishChunk("rook-battery")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenLastCalledWith("/chunks/rook-battery/publish", {
      method: "POST",
    });
    api.mockResolvedValue(refusal("descriptionRequired", 422));
    await expect(publishChunk("rook-battery")).resolves.toEqual({
      error: "descriptionRequired",
    });

    api.mockResolvedValue(refusal("notFound", 404));
    await expect(deleteChunk("rook-battery")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenLastCalledWith("/chunks/rook-battery", {
      method: "DELETE",
    });
    api.mockResolvedValue(refusal("rateLimited", 429));
    await expect(deleteChunk("rook-battery")).resolves.toEqual({
      error: "rateLimited",
    });
  });

  it("says whether a slug is free, or nothing when that cannot be told", async () => {
    api.mockResolvedValue(json({ available: false }));
    await expect(fetchChunkSlugAvailable("rook battery")).resolves.toBe(false);
    expect(api.mock.calls[0]?.[0]).toBe(
      "/chunks/slug-availability?slug=rook%20battery",
    );
    api.mockResolvedValue(refusal("serverError", 500));
    await expect(fetchChunkSlugAvailable("x")).resolves.toBeNull();
  });
});

describe("edit requests", () => {
  const request = {
    id: "r-1",
    proposedTitle: "Rook pair",
    proposedDescription: null,
    comment: "Shorter.",
    createdAt: "2026-12-02T00:00:00.000Z",
    proposer: author,
    self: false,
    checked: true,
  };

  it("are rebuilt field by field, and dropped without a proposer to name", () => {
    expect(asChunkEditRequest({ ...request, extra: 1 })).toEqual(request);
    expect(asChunkEditRequest({ ...request, proposer: null })).toBeNull();
    expect(asChunkEditRequest({ ...request, proposedTitle: 4 })).toBeNull();
    expect(
      asChunkEditRequest({ ...request, self: true, checked: false }),
    ).toMatchObject({ proposer: null, checked: false });
  });

  it("are listed with whether the viewer wrote the chunk", async () => {
    api.mockResolvedValue(
      json({ owner: true, requests: [request, { id: 1 }] }),
    );
    await expect(fetchChunkEditRequests("rook-battery")).resolves.toEqual({
      owner: true,
      requests: [request],
    });
    expect(api.mock.calls[0]?.[0]).toBe("/chunks/rook-battery/edit-requests");
    api.mockResolvedValue(refusal("notFound", 404));
    await expect(fetchChunkEditRequests("gone")).resolves.toBe("notFound");
  });

  it("propose only what differs from the chunk's text", () => {
    const current = { title: "Rook battery", description: null };
    expect(
      editRequestSubmitOf(
        { title: " Rook battery ", description: " Two rooks. ", comment: " " },
        current,
      ),
    ).toEqual({
      proposedTitle: null,
      proposedDescription: "Two rooks.",
      comment: null,
    });
    expect(
      editRequestSubmitOf(
        { title: "Rook pair", description: "", comment: "Shorter." },
        current,
      ),
    ).toEqual({
      proposedTitle: "Rook pair",
      proposedDescription: null,
      comment: "Shorter.",
    });
  });

  it.each([
    [{ proposedTitle: null, proposedDescription: null }, "nothingProposed"],
    [{ proposedTitle: "" }, "titleRequired"],
    [{ proposedTitle: "x".repeat(256) }, "titleTooLong"],
    [{ proposedDescription: "x".repeat(5001) }, "descriptionTooLong"],
    [{ proposedTitle: "T", comment: "x".repeat(2001) }, "commentTooLong"],
    [{ proposedTitle: "T", comment: null }, null],
    [{ proposedDescription: "" }, null],
  ])("%o → %s", (submit, problem) => {
    expect(editRequestProblem(submit)).toBe(problem);
  });

  it("are sent, and accepted, rejected or withdrawn by their own route", async () => {
    api.mockResolvedValue(json({ id: "r-1" }, 201));
    const submit = {
      proposedTitle: "Rook pair",
      proposedDescription: null,
      comment: null,
    };
    await expect(
      submitChunkEditRequest("rook-battery", submit),
    ).resolves.toEqual({ id: "r-1" });
    expect(api).toHaveBeenLastCalledWith("/chunks/rook-battery/edit-requests", {
      method: "POST",
      body: submit,
    });
    api.mockResolvedValue(refusal("alreadyHasPending", 409));
    await expect(
      submitChunkEditRequest("rook-battery", submit),
    ).resolves.toEqual({ error: "alreadyHasPending" });

    api.mockResolvedValue(json({ ok: true }));
    await expect(
      resolveChunkEditRequest("rook-battery", "r/1", "accept"),
    ).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenLastCalledWith(
      "/chunks/rook-battery/edit-requests/r%2F1/accept",
      { method: "POST" },
    );
    api.mockResolvedValue(refusal("alreadyResolved", 409));
    await expect(
      resolveChunkEditRequest("rook-battery", "r-1", "withdraw"),
    ).resolves.toEqual({ error: "alreadyResolved" });
  });
});

describe("the words for a failure", () => {
  it.each([
    ["slugTaken", "chunks.errors.slugTaken", "slug"],
    ["titleUnchanged", "chunks.errors.nothingProposed", "title"],
    ["descriptionRequired", "chunks.errors.descriptionRequired", "description"],
    ["commentTooLong", "chunks.errors.commentTooLong", "comment"],
    ["termsVersionMismatch", "chunks.errors.termsAcceptanceRequired", null],
    ["profileRequired", "chunks.errors.signedOut", null],
    ["invalidInput", "chunks.errors.generic", null],
  ])("%s → %s, on %s", (code, key, field) => {
    expect(chunkErrorKey(code)).toBe(key);
    expect(chunkErrorField(code)).toBe(field);
  });
});

it("names a chunk's comment thread in the app's language", () => {
  expect(chunkCommentTopic("rook battery", "pt-BR")).toEqual({
    path: "/chunks/rook%20battery/comments",
    query: "locale=pt-BR",
  });
});
