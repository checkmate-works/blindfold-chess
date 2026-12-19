import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useAuth } from "../../auth/use-auth";
import { fetchLikeState, toggleLike, type LikeState } from "./likes-api";
import { useLike } from "./use-like";

// The screen is "focused" once, as it mounts.
vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
  useRouter: () => ({}),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native", () => ({ Alert: { alert: vi.fn() } }));
vi.mock("../../auth/use-auth", () => ({ useAuth: vi.fn() }));
vi.mock("../account/auth-prompt", () => ({ showAuthPrompt: vi.fn() }));
vi.mock("./likes-api", () => ({
  likePath: (target: { id: string }) => `/puzzles/${target.id}/like`,
  fetchLikeState: vi.fn(),
  toggleLike: vi.fn(),
}));

const target = { kind: "puzzle", id: "p1" } as const;

function signedIn() {
  vi.mocked(useAuth).mockReturnValue({
    status: "signedIn",
    email: "a@example.com",
    account: { username: "alice" },
  } as unknown as ReturnType<typeof useAuth>);
}

function signedOut() {
  vi.mocked(useAuth).mockReturnValue({
    status: "signedOut",
  } as unknown as ReturnType<typeof useAuth>);
}

/** A read that answers when the test says so. */
function heldRead() {
  let answer: (state: LikeState | "failed") => void = () => {};
  vi.mocked(fetchLikeState).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  return (state: LikeState | "failed") => act(async () => answer(state));
}

beforeEach(() => {
  vi.mocked(fetchLikeState).mockReset();
  vi.mocked(toggleLike).mockReset();
});

describe("useLike", () => {
  it("signed out with the page's count, shows it at once and reads nothing", () => {
    signedOut();
    const { result } = renderHook(() => useLike(target, 4));

    expect(result.current).toMatchObject({
      loading: false,
      liked: false,
      count: 4,
      countLoading: false,
    });
    expect(fetchLikeState).not.toHaveBeenCalled();
  });

  it("signed out without a count, knows the like at once and reads the count", async () => {
    signedOut();
    const answer = heldRead();
    const { result } = renderHook(() => useLike(target));

    expect(result.current).toMatchObject({
      loading: false,
      liked: false,
      count: undefined,
      countLoading: true,
    });

    await answer({ liked: false, likeCount: 2 });
    expect(result.current).toMatchObject({ count: 2, countLoading: false });
  });

  it("signed in, shows the page's count while the viewer's own like is read", async () => {
    signedIn();
    const answer = heldRead();
    const { result } = renderHook(() => useLike(target, 4));

    expect(result.current).toMatchObject({
      loading: true,
      count: 4,
      countLoading: false,
    });
    expect(fetchLikeState).toHaveBeenCalledWith(target, true);

    await answer({ liked: true, likeCount: 5 });
    expect(result.current).toMatchObject({
      loading: false,
      liked: true,
      count: 5,
    });
  });

  it("signed in, takes no press before the viewer's own like is known", async () => {
    signedIn();
    const answer = heldRead();
    const { result } = renderHook(() => useLike(target, 4));

    act(() => result.current.press());
    expect(toggleLike).not.toHaveBeenCalled();

    await answer({ liked: false, likeCount: 4 });
    vi.mocked(toggleLike).mockResolvedValue({ liked: true, likeCount: 5 });
    act(() => result.current.press());
    expect(toggleLike).toHaveBeenCalledOnce();
    await waitFor(() => expect(result.current.count).toBe(5));
  });

  it("signed in, keeps the page's count when the read fails", async () => {
    signedIn();
    const answer = heldRead();
    const { result } = renderHook(() => useLike(target, 4));

    await answer("failed");
    expect(result.current).toMatchObject({
      loading: false,
      liked: false,
      count: 4,
      countLoading: false,
    });
  });
});
