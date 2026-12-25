import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./articles-api", () => ({
  fetchArticle: vi.fn(),
  fetchMemberArticle: vi.fn(),
}));

import { fetchArticle, fetchMemberArticle } from "./articles-api";
import type { Article, MemberArticle } from "./articles-api";
import { loadArticle } from "./load-article";

const publicRead = vi.mocked(fetchArticle);
const memberRead = vi.mocked(fetchMemberArticle);

const editorial: Article = {
  slug: "openings",
  title: "Openings",
  publishedAt: "2026-11-28T00:00:00.000Z",
  pinned: false,
  locale: "en",
  body: { format: "markdown", source: "Body" },
};
const members: MemberArticle = {
  id: "a1",
  slug: "3f9a",
  title: "On the Sicilian",
  excerpt: null,
  publishedAt: "2026-12-01T00:00:00.000Z",
  self: false,
  checked: true,
  author: { userId: "u2", username: "bob", displayName: null },
  blocks: [],
};

beforeEach(() => {
  publicRead.mockReset();
  memberRead.mockReset();
});

describe("loadArticle", () => {
  it.each(["guest", "member", "unknown"] as const)(
    "shows the operator's article to a %s without asking for a member's",
    async (viewer) => {
      publicRead.mockResolvedValue(editorial);

      await expect(loadArticle("openings", "ja", viewer)).resolves.toEqual({
        status: "editorial",
        article: editorial,
      });
      expect(publicRead).toHaveBeenCalledWith("openings", "ja");
      expect(memberRead).not.toHaveBeenCalled();
    },
  );

  it("reads a member's article for a member", async () => {
    publicRead.mockResolvedValue("memberArticle");
    memberRead.mockResolvedValue(members);

    await expect(loadArticle("3f9a", "en", "member")).resolves.toEqual({
      status: "member",
      article: members,
    });
    expect(memberRead).toHaveBeenCalledWith("3f9a");
  });

  it("offers the account in place of a member's article to anyone else, asking for nothing of it", async () => {
    publicRead.mockResolvedValue("memberArticle");

    await expect(loadArticle("3f9a", "en", "guest")).resolves.toEqual({
      status: "signUp",
    });
    expect(memberRead).not.toHaveBeenCalled();
  });

  it("keeps waiting on a member's article while the account is still loading", async () => {
    publicRead.mockResolvedValue("memberArticle");

    await expect(loadArticle("3f9a", "en", "unknown")).resolves.toEqual({
      status: "loading",
    });
    expect(memberRead).not.toHaveBeenCalled();
  });

  it.each(["notFound", "signUp", "failed"] as const)(
    "passes on the member read's %s",
    async (answer) => {
      publicRead.mockResolvedValue("memberArticle");
      memberRead.mockResolvedValue(answer);

      await expect(loadArticle("3f9a", "en", "member")).resolves.toEqual({
        status: answer,
      });
    },
  );

  it.each(["notFound", "failed"] as const)(
    "passes on the public read's %s",
    async (answer) => {
      publicRead.mockResolvedValue(answer);

      await expect(loadArticle("x", "en", "member")).resolves.toEqual({
        status: answer,
      });
      expect(memberRead).not.toHaveBeenCalled();
    },
  );
});
