import { beforeEach, describe, expect, it, vi } from "vitest";
import { readTermsAcceptance } from "./terms-acceptance";
import { callMobileApi } from "../../auth/api-client";
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

beforeEach(() => vi.mocked(callMobileApi).mockReset());
describe("terms acceptance", () => {
  it("reads the version the registration form shows", async () => {
    vi.mocked(callMobileApi).mockResolvedValue(
      Response.json({ currentVersion: "2026-12-06", accepted: false }),
    );
    expect(await readTermsAcceptance()).toEqual({
      currentVersion: "2026-12-06",
      accepted: false,
    });
    expect(callMobileApi).toHaveBeenCalledWith("/terms-acceptance");
  });
  it("does not turn unavailable terms into an acceptance", async () => {
    vi.mocked(callMobileApi).mockResolvedValue("offline");
    expect(await readTermsAcceptance()).toEqual({ error: "offline" });
    expect(callMobileApi).toHaveBeenCalledTimes(1);
  });
  it("answers an error for a 2xx whose body is not JSON", async () => {
    vi.mocked(callMobileApi).mockResolvedValue(new Response("<html></html>"));
    expect(await readTermsAcceptance()).toEqual({ error: "serverError" });
  });
});
