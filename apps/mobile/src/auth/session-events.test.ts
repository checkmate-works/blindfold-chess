import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callMobileApi } from "./api-client";
import { reportSessionEvent } from "./session-events";

vi.mock("./api-client", () => ({ callMobileApi: vi.fn() }));

describe("reportSessionEvent", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("posts the event", async () => {
    vi.mocked(callMobileApi).mockResolvedValue(new Response("{}"));
    await reportSessionEvent("login");
    expect(callMobileApi).toHaveBeenCalledWith("/session-events", {
      method: "POST",
      body: { event: "login" },
    });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("resolves when the server cannot be reached or the call throws", async () => {
    vi.mocked(callMobileApi).mockResolvedValueOnce("offline");
    await expect(reportSessionEvent("logout")).resolves.toBeUndefined();
    vi.mocked(callMobileApi).mockRejectedValueOnce(new Error("storage"));
    await expect(reportSessionEvent("logout")).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});
