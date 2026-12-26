import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));
// The chunks' reader lives beside the web's address, whose module loads
// native modules.
vi.mock("../../lib/web-pages", () => ({
  WEB_ORIGIN: "https://www.blindfold-chess.online",
}));

import {
  captivePortalResponse,
  jsonResponse as json,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchPositionTags } from "./position-tags-api";

const api = vi.mocked(callMobileApi);

const theme = {
  id: "t-1",
  slug: "fork",
  label: "Fork",
  category: "tactics",
  definition: "One piece attacks two at once",
};
const chunk = {
  id: "c-1",
  slug: "rook-battery",
  title: "Rook battery",
  description: null,
  representativeFen: "8/8/8/8/8/8/3R4/3R4 w - - 0 1",
  annotations: { arrows: [], circles: [] },
  status: "published",
  createdAt: "2026-12-01T00:00:00.000Z",
  likeCount: 0,
  liked: false,
  self: false,
  checked: true,
  author: {
    userId: "u-bob",
    username: "bob",
    displayName: "Bob",
    avatarUrl: null,
  },
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchPositionTags", () => {
  it("asks for the themes in the app's language, and for the chunks held", async () => {
    api.mockImplementation(async () => json({ themes: [], chunks: [] }));

    await fetchPositionTags("pt-BR", ["c-1", "c-2"]);
    expect(api.mock.lastCall?.[0]).toBe(
      "/position-tags?locale=pt-BR&chunkIds=c-1,c-2",
    );

    await fetchPositionTags("ja", []);
    expect(api.mock.lastCall?.[0]).toBe("/position-tags?locale=ja");
  });

  it("reads the themes and the chunks", async () => {
    api.mockResolvedValue(json({ themes: [theme], chunks: [chunk] }));

    expect(await fetchPositionTags("en", ["c-1"])).toEqual({
      themes: [theme],
      chunks: [chunk],
    });
  });

  it("drops an entry it cannot draw and keeps the others", async () => {
    const { label: _label, ...unnamed } = theme;
    api.mockResolvedValue(
      json({
        themes: [null, unnamed, { ...theme, category: 3 }, theme],
        // The last has no author, whom the viewer could then not block.
        chunks: [
          "c-0",
          { ...chunk, title: null },
          chunk,
          { ...chunk, author: null },
        ],
      }),
    );

    expect(await fetchPositionTags("en", ["c-1"])).toEqual({
      themes: [theme],
      chunks: [chunk],
    });
  });

  it("keeps a theme without a readable definition, as one without any", async () => {
    const { definition: _definition, ...undefinedTheme } = theme;
    api.mockResolvedValue(
      json({
        themes: [undefinedTheme, { ...theme, definition: 1 }],
        chunks: [],
      }),
    );

    expect(await fetchPositionTags("en", [])).toEqual({
      themes: [
        { ...theme, definition: null },
        { ...theme, definition: null },
      ],
      chunks: [],
    });
  });

  it.each([
    ["no list of themes", { chunks: [] }],
    ["no list of chunks", { themes: [] }],
    ["not an object", null],
  ])("fails on a body with %s", async (_what, body) => {
    api.mockResolvedValue(json(body));
    expect(await fetchPositionTags("en", [])).toBe("failed");
  });

  it("fails without an answer, on a refusal and on a page that is not the API's", async () => {
    api.mockResolvedValue("offline");
    expect(await fetchPositionTags("en", [])).toBe("failed");
    api.mockResolvedValue(json({ error: "unauthorized" }, 401));
    expect(await fetchPositionTags("en", [])).toBe("failed");
    api.mockResolvedValue(captivePortalResponse());
    expect(await fetchPositionTags("en", [])).toBe("failed");
  });
});
