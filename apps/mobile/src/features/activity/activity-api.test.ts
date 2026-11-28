import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client", () => ({
  callMobileApi: vi.fn(),
}));

import { callMobileApi } from "../../auth/api-client";
import { fetchExpActivity } from "./activity-api";

const api = vi.mocked(callMobileApi);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  api.mockReset();
});

describe("fetchExpActivity", () => {
  it("parses the days, the breakdown and the instant", async () => {
    api.mockResolvedValue(
      json({
        daily: { "2026-11-28": 30 },
        dailyByModule: { "2026-11-28": { legal_moves: 20, unknown: 10 } },
        asOf: "2026-11-29T03:00:00.000Z",
      }),
    );

    expect(await fetchExpActivity()).toEqual({
      daily: { "2026-11-28": 30 },
      dailyByModule: { "2026-11-28": { legal_moves: 20, unknown: 10 } },
      asOf: new Date("2026-11-29T03:00:00.000Z"),
    });
    expect(api).toHaveBeenCalledWith("/activity");
  });

  it("drops amounts that are not numbers", async () => {
    api.mockResolvedValue(
      json({
        daily: { "2026-11-28": 30, "2026-11-27": "5" },
        dailyByModule: { "2026-11-28": { legal_moves: null }, x: 3 },
        asOf: "2026-11-29T03:00:00.000Z",
      }),
    );

    expect(await fetchExpActivity()).toMatchObject({
      daily: { "2026-11-28": 30 },
      dailyByModule: { "2026-11-28": {} },
    });
  });

  it("fails on a body without a usable instant", async () => {
    api.mockResolvedValue(json({ daily: {}, dailyByModule: {}, asOf: "x" }));
    expect(await fetchExpActivity()).toEqual({ error: "serverError" });
  });

  it("passes the client's failure through", async () => {
    api.mockResolvedValue("offline");
    expect(await fetchExpActivity()).toEqual({ error: "offline" });
  });

  it("fails on an error status", async () => {
    api.mockResolvedValue(json({}, 500));
    expect(await fetchExpActivity()).toEqual({ error: "serverError" });
  });
});
