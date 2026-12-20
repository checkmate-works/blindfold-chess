import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callMobileApi } from "./api-client";

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@blindfold-chess/features/streak", async (importActual) => ({
  ...(await importActual<typeof import("@blindfold-chess/features/streak")>()),
  currentTimeZone: () => "Asia/Tokyo",
}));
vi.mock("./supabase-client", () => ({
  backendConfig: { apiOrigin: "https://example.test" },
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "token" } },
      }),
    },
  },
}));

describe("callMobileApi", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["signed in", {}],
    ["anonymous", { anonymous: true }],
  ])(
    "names the platform it runs on (%s), which the server records as where a member registered",
    async (_, init) => {
      await callMobileApi("/username", { method: "POST", ...init });
      const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(request.headers).toMatchObject({ "X-App-Platform": "android" });
    },
  );

  it("names the device's time zone, which dates a practice day on the server", async () => {
    await callMobileApi("/puzzles/results", { method: "POST", body: {} });
    const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(request.headers).toMatchObject({ "X-Time-Zone": "Asia/Tokyo" });
  });

  it("sends a PATCH with its JSON body and the token, as an edit route takes it", async () => {
    await callMobileApi("/games/shared/g1", {
      method: "PATCH",
      body: { title: "New title" },
    });
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example.test/api/mobile/v1/games/shared/g1");
    expect(request.method).toBe("PATCH");
    expect(request.body).toBe(JSON.stringify({ title: "New title" }));
    expect(request.headers).toMatchObject({ Authorization: "Bearer token" });
  });
});
