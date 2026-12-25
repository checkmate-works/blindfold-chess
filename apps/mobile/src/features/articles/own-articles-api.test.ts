import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: the refusals are codes it reads out of the
// error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  createOwnArticle,
  deleteOwnArticle,
  fetchOwnArticle,
  fetchOwnArticles,
  ownArticleErrorKey,
  publishOwnArticle,
  saveOwnArticle,
  unpublishOwnArticle,
} from "./own-articles-api";

const api = vi.mocked(callMobileApi);

const summary = {
  id: "a1",
  slug: "3f9a",
  title: "On the Sicilian",
  status: "published",
  publishedAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
  checked: true,
};
const paragraph = (value: string) => ({
  type: "paragraph",
  inline: [{ type: "text", text: value }],
});

beforeEach(() => {
  api.mockReset();
});

describe("fetchOwnArticles", () => {
  it("reads the list and whether the member may write, dropping a row it cannot read", async () => {
    api.mockResolvedValue(
      json({ canWrite: true, articles: [summary, { id: "a2" }] }),
    );

    expect(await fetchOwnArticles()).toEqual({
      canWrite: true,
      articles: [summary],
    });
  });

  it("answers the server's refusal", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));

    expect(await fetchOwnArticles()).toEqual({ error: "profileRequired" });
  });
});

describe("fetchOwnArticle", () => {
  it("writes the body back as the text the editor holds", async () => {
    api.mockResolvedValue(
      json({
        ...summary,
        blocks: [
          {
            type: "heading",
            level: 2,
            inline: [{ type: "text", text: "Why" }],
          },
          paragraph("Because."),
        ],
      }),
    );

    expect(await fetchOwnArticle("a1")).toEqual({
      ...summary,
      source: "## Why\n\nBecause.",
    });
  });

  it.each([
    ["the server offers no editor for it", null],
    [
      "it holds a kind of block this build does not know",
      [{ type: "callout" }],
    ],
    [
      "the text could not say it back",
      [
        {
          type: "list",
          ordered: false,
          start: 1,
          items: [{ inline: [], children: [] }],
        },
        {
          type: "list",
          ordered: false,
          start: 1,
          items: [{ inline: [], children: [] }],
        },
      ],
    ],
  ])("offers no text for a body when %s", async (_label, blocks) => {
    api.mockResolvedValue(json({ ...summary, blocks }));

    expect(await fetchOwnArticle("a1")).toEqual({ ...summary, source: null });
  });

  it("answers notFound for an article that is not the member's", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));

    expect(await fetchOwnArticle("a1")).toEqual({ error: "notFound" });
  });
});

describe("the writes", () => {
  it("creates a draft from the blocks the text parses into, in the app's language", async () => {
    api.mockResolvedValue(json({ id: "a9" }, 201));

    expect(
      await createOwnArticle({ title: "Mine", source: "Hello **you**" }, "ja"),
    ).toEqual({ id: "a9" });
    expect(api).toHaveBeenCalledWith("/my-articles", {
      method: "POST",
      body: {
        title: "Mine",
        locale: "ja",
        blocks: [
          {
            type: "paragraph",
            inline: [
              { type: "text", text: "Hello " },
              { type: "bold", children: [{ type: "text", text: "you" }] },
            ],
          },
        ],
      },
    });
  });

  it("saves the title and the blocks", async () => {
    api.mockResolvedValue(json({ success: true }));

    expect(await saveOwnArticle("a1", { title: "Mine", source: "Hi" })).toEqual(
      {
        ok: true,
      },
    );
    expect(api).toHaveBeenCalledWith("/my-articles/a1", {
      method: "PATCH",
      body: { title: "Mine", blocks: [paragraph("Hi")] },
    });
  });

  it("publishes, unpublishes and deletes by the article's id", async () => {
    api.mockResolvedValue(json({ success: true }));

    await publishOwnArticle("a1");
    await unpublishOwnArticle("a1");
    await deleteOwnArticle("a1");

    expect(api.mock.calls).toEqual([
      ["/my-articles/a1/publication", { method: "POST" }],
      ["/my-articles/a1/publication", { method: "DELETE" }],
      ["/my-articles/a1", { method: "DELETE" }],
    ]);
  });

  it("answers the code of a refused write", async () => {
    api.mockResolvedValue(json({ error: "removedByModeration" }, 409));

    expect(await saveOwnArticle("a1", { title: "Mine", source: "Hi" })).toEqual(
      {
        error: "removedByModeration",
      },
    );
  });
});

describe("ownArticleErrorKey", () => {
  it.each([
    ["invalidTitle", "invalidTitle"],
    ["notAvailable", "notAvailable"],
    ["termsAcceptanceRequired", "termsRequired"],
    ["removedByModeration", "removed"],
    ["banned", "forbidden"],
    ["serverError", "generic"],
  ])("gives %s the words of %s", (code, word) => {
    expect(ownArticleErrorKey(code)).toBe(`articles.write.errors.${word}`);
  });
});
