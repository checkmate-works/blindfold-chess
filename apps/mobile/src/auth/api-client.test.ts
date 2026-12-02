import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callMobileApi } from "./api-client";

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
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
});
