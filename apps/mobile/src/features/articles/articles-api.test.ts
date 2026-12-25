import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: `memberArticle`, `notFound` and
// `profileRequired` are codes it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchArticle,
  fetchArticlePage,
  fetchMemberArticle,
  fetchMemberArticlesPage,
} from "./articles-api";

const api = vi.mocked(callMobileApi);

const summary = {
  slug: "openings",
  title: "Openings",
  publishedAt: "2026-11-28T00:00:00.000Z",
  pinned: true,
};
const paragraph = (value: string) => ({
  type: "paragraph",
  inline: [{ type: "text", text: value }],
});
const memberSummary = {
  slug: "3f9a",
  title: "On the Sicilian",
  excerpt: "Why I play it",
  publishedAt: "2026-12-01T00:00:00.000Z",
  self: false,
  checked: true,
};
const author = {
  userId: "u2",
  username: "bob",
  displayName: "Bob",
  avatarUrl: null,
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchArticlePage", () => {
  it("asks for the page in the app's language without a token", async () => {
    api.mockResolvedValue(json({ items: [], page: 2, totalPages: 2 }));
    await fetchArticlePage(2, "pt-BR");
    expect(api).toHaveBeenCalledWith("/articles?page=2&locale=pt-BR", {
      anonymous: true,
    });
  });

  it("keeps well-formed items and drops the rest", async () => {
    api.mockResolvedValue(
      json({
        items: [summary, { ...summary, pinned: "yes" }],
        page: 1,
        totalPages: 1,
      }),
    );
    await expect(fetchArticlePage(1, "en")).resolves.toEqual({
      items: [summary],
      page: 1,
      totalPages: 1,
    });
  });

  it("resolves to failed for a body that is not ours, no page numbers, offline or a non-2xx", async () => {
    for (const answer of [
      portalPage(),
      json({ items: [] }),
      "offline" as const,
      json({ error: "temporarilyUnavailable" }, 503),
    ]) {
      api.mockResolvedValue(answer);
      await expect(fetchArticlePage(1, "en")).resolves.toBe("failed");
    }
  });
});

describe("fetchArticle", () => {
  it("reads a Markdown article without a token", async () => {
    api.mockResolvedValue(
      json({
        ...summary,
        locale: "en",
        body: { format: "markdown", source: "# Hi" },
      }),
    );

    await expect(fetchArticle("openings", "ja")).resolves.toEqual({
      ...summary,
      locale: "en",
      body: { format: "markdown", source: "# Hi" },
    });
    expect(api).toHaveBeenCalledWith("/articles/openings?locale=ja", {
      anonymous: true,
    });
  });

  it("reads an editor article's blocks, images and links kept, unknown kinds skipped", async () => {
    const image = { type: "image", alt: "", src: "https://cdn.example/a.png" };
    api.mockResolvedValue(
      json({
        ...summary,
        locale: "en",
        body: {
          format: "blocks",
          blocks: [paragraph("a"), { type: "hologram" }, image],
        },
      }),
    );

    await expect(fetchArticle("openings", "en")).resolves.toMatchObject({
      body: { format: "blocks", blocks: [paragraph("a"), image] },
    });
  });

  it.each(["memberArticle", "notFound"] as const)(
    "passes the server's %s on",
    async (code) => {
      api.mockResolvedValue(
        json({ error: code }, code === "notFound" ? 404 : 403),
      );
      await expect(fetchArticle("x", "en")).resolves.toBe(code);
    },
  );

  it("resolves to failed for a body in a form it cannot draw, a body that is not ours, or no answer", async () => {
    for (const answer of [
      json({ ...summary, locale: "en", body: { format: "hologram" } }),
      json({ ...summary, locale: "en" }),
      json({ title: "No slug" }),
      portalPage(),
      "offline" as const,
      json({ error: "temporarilyUnavailable" }, 503),
    ]) {
      api.mockResolvedValue(answer);
      await expect(fetchArticle("x", "en")).resolves.toBe("failed");
    }
  });
});

describe("fetchMemberArticle", () => {
  const sent = (overrides: Record<string, unknown> = {}) =>
    json({
      ...memberSummary,
      id: "a1",
      author,
      body: { format: "blocks", blocks: [paragraph("Text")] },
      ...overrides,
    });

  it("reads another member's article with its author, by the member's token", async () => {
    api.mockResolvedValue(sent());

    await expect(fetchMemberArticle("3f9a")).resolves.toEqual({
      ...memberSummary,
      id: "a1",
      author,
      blocks: [paragraph("Text")],
    });
    expect(api).toHaveBeenCalledWith("/member-articles/3f9a");
  });

  it("drops an image, an embed and a link the server should not have sent", async () => {
    api.mockResolvedValue(
      sent({
        body: {
          format: "blocks",
          blocks: [
            { type: "image", alt: "", src: "https://storage.example/a.png" },
            {
              type: "paragraph",
              inline: [
                {
                  type: "link",
                  href: "https://spam.example",
                  children: [{ type: "text", text: "my site" }],
                },
              ],
            },
          ],
        },
      }),
    );

    const article = await fetchMemberArticle("3f9a");

    expect(article).toMatchObject({
      blocks: [{ type: "omitted", kind: "image" }, paragraph("my site")],
    });
    expect(JSON.stringify(article)).not.toMatch(
      /storage\.example|spam\.example/,
    );
  });

  it("reads the viewer's own unchecked article, which has no author", async () => {
    api.mockResolvedValue(sent({ self: true, checked: false, author: null }));

    await expect(fetchMemberArticle("3f9a")).resolves.toMatchObject({
      self: true,
      checked: false,
      author: null,
    });
  });

  it("does not draw another member's article that names no author to block", async () => {
    api.mockResolvedValue(sent({ author: null }));
    await expect(fetchMemberArticle("3f9a")).resolves.toBe("failed");
  });

  it("does not draw a member article sent as Markdown, which the app would parse into links", async () => {
    api.mockResolvedValue(
      sent({
        body: { format: "markdown", source: "[x](https://spam.example)" },
      }),
    );
    await expect(fetchMemberArticle("3f9a")).resolves.toBe("failed");
  });

  it("tells not found, an account to set up, and a failure apart", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchMemberArticle("x")).resolves.toBe("notFound");
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(fetchMemberArticle("x")).resolves.toBe("signUp");
    api.mockResolvedValue("signedOut");
    await expect(fetchMemberArticle("x")).resolves.toBe("signUp");
    api.mockResolvedValue(json({ error: "banned" }, 403));
    await expect(fetchMemberArticle("x")).resolves.toBe("failed");
    api.mockResolvedValue(portalPage());
    await expect(fetchMemberArticle("x")).resolves.toBe("failed");
  });
});

describe("fetchMemberArticlesPage", () => {
  it("reads a member's page, dropping rows that lack a field", async () => {
    api.mockResolvedValue(
      json({
        articles: [memberSummary, { ...memberSummary, checked: undefined }],
        page: 1,
        hasMore: true,
      }),
    );

    await expect(fetchMemberArticlesPage("bob", 1)).resolves.toEqual({
      articles: [memberSummary],
      page: 1,
      hasMore: true,
    });
    expect(api).toHaveBeenCalledWith("/members/bob/articles?page=1");
  });

  it("tells a member who may not be shown from a failure", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchMemberArticlesPage("bob", 1)).resolves.toBe("notFound");
    api.mockResolvedValue(json({ articles: [] }));
    await expect(fetchMemberArticlesPage("bob", 1)).resolves.toBe("failed");
    api.mockResolvedValue("offline");
    await expect(fetchMemberArticlesPage("bob", 1)).resolves.toBe("failed");
  });
});
