import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MobileAccount } from "./account";

type Listener = (
  event: string,
  session: { user: { id: string; email: string } } | null,
) => void;

const mocks = vi.hoisted(() => ({
  fetchAccount: vi.fn(),
  unregisterPushToken: vi.fn(),
  signOut: vi.fn(),
  reportSessionEvent: vi.fn(),
  listener: undefined as Listener | undefined,
}));

vi.mock("./account", () => ({ fetchAccount: mocks.fetchAccount }));
// The API client names the platform in a header; the real module is Flow,
// which Vitest cannot parse.
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("./supabase-client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (listener: Listener) => {
        mocks.listener = listener;
      },
      signOut: mocks.signOut,
    },
  },
}));

vi.mock("./session-events", () => ({
  reportSessionEvent: mocks.reportSessionEvent,
}));

vi.mock("../features/streak/streak-api", () => ({
  unregisterPushToken: mocks.unregisterPushToken,
}));

function account(userId: string): MobileAccount {
  return { userId, email: null, username: "player", banned: false };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function signIn(id: string) {
  mocks.listener?.("SIGNED_IN", { user: { id, email: `${id}@example.com` } });
}

async function loadModule() {
  vi.resetModules();
  return import("./use-auth");
}

describe("refreshAccount", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetchAccount.mockReset();
    mocks.listener = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shares one /me request between calls made while it is in progress", async () => {
    const { refreshAccount, getAuthState } = await loadModule();
    const response = deferred<MobileAccount>();
    mocks.fetchAccount.mockReturnValue(response.promise);
    signIn("u1");

    const first = refreshAccount();
    const second = refreshAccount();
    vi.runAllTimers(); // the auth listener's own deferred refresh
    expect(mocks.fetchAccount).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);

    response.resolve(account("u1"));
    await expect(first).resolves.toEqual(account("u1"));
    expect(getAuthState().account).toEqual(account("u1"));
  });

  it("sends a new request once the previous one has settled, so a failed load can be retried", async () => {
    const { refreshAccount, getAuthState } = await loadModule();
    mocks.fetchAccount.mockResolvedValueOnce({ error: "serverError" });
    signIn("u1");

    await refreshAccount();
    expect(getAuthState().account).toBeUndefined();
    expect(getAuthState().accountError).toBe(true);

    mocks.fetchAccount.mockResolvedValueOnce(account("u1"));
    await refreshAccount();
    expect(mocks.fetchAccount).toHaveBeenCalledTimes(2);
    expect(getAuthState().account).toEqual(account("u1"));
    expect(getAuthState().accountError).toBe(false);
  });

  it("does not hand a request made for one user to the next user, and drops its answer", async () => {
    const { refreshAccount, getAuthState } = await loadModule();
    const forFirst = deferred<MobileAccount>();
    mocks.fetchAccount.mockReturnValueOnce(forFirst.promise);
    signIn("u1");
    const first = refreshAccount();

    mocks.fetchAccount.mockResolvedValueOnce(account("u2"));
    signIn("u2");
    const second = refreshAccount();
    expect(second).not.toBe(first);

    await second;
    forFirst.resolve(account("u1"));
    await expect(first).resolves.toBeUndefined();
    expect(getAuthState().account).toEqual(account("u2"));
  });

  it("does nothing while signed out", async () => {
    const { refreshAccount } = await loadModule();
    mocks.listener?.("SIGNED_OUT", null);
    await expect(refreshAccount()).resolves.toBeUndefined();
    expect(mocks.fetchAccount).not.toHaveBeenCalled();
  });
});

describe("accountNeedsRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetchAccount.mockReset();
    mocks.listener = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("holds again when a later refresh of a confirmed account fails", async () => {
    const { refreshAccount, getAuthState, accountNeedsRefresh } =
      await loadModule();
    mocks.fetchAccount.mockResolvedValueOnce(account("u1"));
    signIn("u1");
    await refreshAccount();
    expect(accountNeedsRefresh(getAuthState())).toBe(false);

    mocks.fetchAccount.mockResolvedValueOnce({ error: "network" });
    await refreshAccount();
    expect(getAuthState().account).toEqual(account("u1"));
    expect(accountNeedsRefresh(getAuthState())).toBe(true);
  });

  it("never holds while signed out", async () => {
    const { getAuthState, accountNeedsRefresh } = await loadModule();
    mocks.listener?.("SIGNED_OUT", null);
    expect(accountNeedsRefresh(getAuthState())).toBe(false);
  });
});

describe("the device's copy of the account", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetchAccount.mockReset();
    mocks.listener = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is drawn at launch until /me answers, then replaced by the answer", async () => {
    const { saveAccountSnapshot } = await import("./account-snapshot");
    await saveAccountSnapshot({ ...account("u1"), username: "cached" });
    const { getAuthState } = await loadModule();
    const response = deferred<MobileAccount>();
    mocks.fetchAccount.mockReturnValue(response.promise);

    signIn("u1");
    await vi.waitFor(() =>
      expect(getAuthState().account?.username).toBe("cached"),
    );

    vi.runAllTimers();
    response.resolve(account("u1"));
    await vi.waitFor(() =>
      expect(getAuthState().account?.username).toBe("player"),
    );
  });

  it("never replaces an answer that came first", async () => {
    const { saveAccountSnapshot } = await import("./account-snapshot");
    await saveAccountSnapshot({ ...account("u1"), username: "cached" });
    const { refreshAccount, getAuthState } = await loadModule();
    mocks.fetchAccount.mockResolvedValue(account("u1"));

    signIn("u1");
    await refreshAccount();
    // Let the copy's read, started at sign-in, finish before looking.
    await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
    await saveAccountSnapshot({ ...account("u1"), username: "later" });
    expect(getAuthState().account?.username).toBe("player");
  });

  it("leaves the account waiting for /me, so a launch that was offline keeps retrying", async () => {
    const { saveAccountSnapshot } = await import("./account-snapshot");
    await saveAccountSnapshot({ ...account("u1"), username: "cached" });
    const { refreshAccount, getAuthState, accountNeedsRefresh } =
      await loadModule();
    // Offline: every request fails, the listener's own one included.
    mocks.fetchAccount.mockResolvedValue({ error: "network" });

    signIn("u1");
    await vi.waitFor(() =>
      expect(getAuthState().account?.username).toBe("cached"),
    );
    expect(accountNeedsRefresh(getAuthState())).toBe(true);

    // The launch's own request fails: the copy stays drawn, still unconfirmed.
    await refreshAccount();
    expect(getAuthState().accountError).toBe(true);
    expect(getAuthState().account?.username).toBe("cached");
    expect(accountNeedsRefresh(getAuthState())).toBe(true);

    // Back online, the next retry replaces it and the retries stop.
    mocks.fetchAccount.mockResolvedValue(account("u1"));
    await refreshAccount();
    expect(getAuthState().account?.username).toBe("player");
    expect(accountNeedsRefresh(getAuthState())).toBe(false);
  });

  it("is removed on sign-out together with the dojo record's copy", async () => {
    const { default: AsyncStorage } =
      await import("@react-native-async-storage/async-storage");
    await AsyncStorage.setItem(
      "DOJO_SERVER_PROGRESS_V1",
      JSON.stringify({ userId: "u1" }),
    );
    await loadModule();
    mocks.listener?.("SIGNED_OUT", null);
    await vi.waitFor(async () =>
      expect(await AsyncStorage.getItem("DOJO_SERVER_PROGRESS_V1")).toBeNull(),
    );
  });

  it("is removed on sign-out", async () => {
    const { saveAccountSnapshot, readAccountSnapshot } =
      await import("./account-snapshot");
    await saveAccountSnapshot(account("u1"));
    await loadModule();
    mocks.listener?.("SIGNED_OUT", null);
    await vi.waitFor(async () =>
      expect(await readAccountSnapshot("u1")).toBeUndefined(),
    );
  });
});

describe("patchAccount", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.fetchAccount.mockReset();
    mocks.listener = undefined;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("changes the loaded account in place and in the device's copy", async () => {
    const { refreshAccount, patchAccount, getAuthState } = await loadModule();
    const { readAccountSnapshot } = await import("./account-snapshot");
    mocks.fetchAccount.mockResolvedValue(account("u1"));
    signIn("u1");
    await refreshAccount();

    patchAccount({ hiddenFromLeaderboard: true });
    expect(getAuthState().account?.hiddenFromLeaderboard).toBe(true);
    expect(getAuthState().account?.username).toBe("player");
    await vi.waitFor(async () =>
      expect((await readAccountSnapshot("u1"))?.hiddenFromLeaderboard).toBe(
        true,
      ),
    );
  });

  it("does nothing while no account is loaded", async () => {
    const { patchAccount, getAuthState } = await loadModule();
    mocks.listener?.("SIGNED_OUT", null);
    patchAccount({ hiddenFromLeaderboard: true });
    expect(getAuthState().account).toBeUndefined();
  });
});

describe("signOut notification cleanup", () => {
  it("keeps the session on failed cleanup and permits a successful retry", async () => {
    const { signOut } = await loadModule();
    const { writePushRegistration, readPushRegistration } =
      await import("../features/streak/push-registration-store");
    await writePushRegistration({
      userId: "u1",
      token: "ExponentPushToken[device]",
      locale: "ja",
      timeZone: "Asia/Tokyo",
      registeredOn: "2026-12-05",
    });
    mocks.unregisterPushToken
      .mockResolvedValueOnce("offline")
      .mockResolvedValueOnce(null);
    await expect(signOut()).rejects.toThrow();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(await readPushRegistration()).toBeDefined();
    await signOut();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(await readPushRegistration()).toBeUndefined();
  });
});

describe("signOut logout report", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.signOut.mockReset();
    mocks.reportSessionEvent.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports the logout before dropping the session it needs", async () => {
    const { signOut } = await loadModule();
    const report = deferred<void>();
    mocks.reportSessionEvent.mockReturnValue(report.promise);

    const done = signOut();
    await vi.waitFor(() =>
      expect(mocks.reportSessionEvent).toHaveBeenCalledWith("logout"),
    );
    expect(mocks.signOut).not.toHaveBeenCalled();
    report.resolve();
    await done;
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it("signs out anyway when the report gets no answer", async () => {
    const { signOut } = await loadModule();
    mocks.reportSessionEvent.mockReturnValue(new Promise(() => undefined));

    const done = signOut();
    await vi.advanceTimersByTimeAsync(3_000);
    await done;
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it("reports nothing for an account that was just deleted", async () => {
    const { signOut } = await loadModule();
    await signOut({ accountGone: true });
    expect(mocks.reportSessionEvent).not.toHaveBeenCalled();
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });
});
