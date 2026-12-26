import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { readTermsAcceptance } from "../account/terms-acceptance";
import { useTermsGate } from "./use-terms-gate";

vi.mock("../account/terms-acceptance", () => ({
  readTermsAcceptance: vi.fn(),
}));
vi.mock("./publish-api", () => ({
  TERMS_REQUIRED_ERROR: "moderation.termsAcceptanceRequired",
  acceptTerms: vi.fn(),
}));

const read = vi.mocked(readTermsAcceptance);

beforeEach(() => {
  read.mockReset();
  read.mockResolvedValue({ accepted: true, currentVersion: "1" });
});

it.each(["moderation.termsAcceptanceRequired", "termsAcceptanceRequired"])(
  "asks for the terms now in force after the refusal %s",
  async (code) => {
    const { result } = renderHook(() => useTermsGate(true));
    await waitFor(() => expect(result.current.status).toBe("accepted"));
    read.mockResolvedValue({ accepted: false, currentVersion: "2" });
    act(() => result.current.onRefused(code));
    await waitFor(() => expect(result.current.status).toBe("required"));
    expect(result.current.satisfied).toBe(false);
  },
);

it("reads nothing again after any other refusal", async () => {
  const { result } = renderHook(() => useTermsGate(true));
  await waitFor(() => expect(result.current.status).toBe("accepted"));
  act(() => result.current.onRefused("rateLimited"));
  expect(read).toHaveBeenCalledTimes(1);
});
