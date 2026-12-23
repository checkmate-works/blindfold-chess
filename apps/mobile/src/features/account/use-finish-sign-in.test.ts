import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reset = vi.fn();
const goBack = vi.fn();
const stackState = {
  key: "stack-account",
  index: 1,
  routeNames: ["welcome", "sign-in", "sign-up", "setup-username"],
  routes: [
    { key: "welcome-1", name: "welcome" },
    { key: "sign-up-2", name: "sign-up" },
  ],
  routeKeySeq: 2,
  stale: false as const,
  type: "stack",
};
vi.mock("expo-router", () => ({
  useNavigation: () => ({
    getState: () => stackState,
    reset,
    getParent: () => ({ goBack }),
  }),
}));

let account: { username: string | null } | undefined;
vi.mock("../../auth/use-auth", () => ({
  refreshAccount: () => Promise.resolve(account),
}));

const reportSessionEvent = vi.hoisted(() => vi.fn());
vi.mock("../../auth/session-events", () => ({ reportSessionEvent }));

import { useFinishSignIn } from "./use-finish-sign-in";

describe("useFinishSignIn", () => {
  beforeEach(() => {
    reset.mockClear();
    goBack.mockClear();
    reportSessionEvent.mockReset();
  });

  // Expo Router ignores a RESET whose payload is not a complete state, which
  // left the code screen up after a successful sign-up.
  it("resets the account stack to username setup with a complete state", async () => {
    account = { username: null };
    const { result } = renderHook(() => useFinishSignIn());
    await result.current();

    expect(reset).toHaveBeenCalledWith({
      ...stackState,
      index: 0,
      routes: [{ name: "setup-username" }],
    });
    expect(goBack).not.toHaveBeenCalled();
  });

  it("closes the modal for an account that has a username", async () => {
    account = { username: "knight" };
    const { result } = renderHook(() => useFinishSignIn());
    await result.current();

    expect(goBack).toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
  });

  it("reports one login, and does not wait for the report", async () => {
    account = { username: "knight" };
    reportSessionEvent.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useFinishSignIn());
    await result.current();

    expect(reportSessionEvent.mock.calls).toEqual([["login"]]);
    expect(goBack).toHaveBeenCalled();
  });
});
