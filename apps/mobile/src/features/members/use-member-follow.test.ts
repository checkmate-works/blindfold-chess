import { Alert } from "react-native";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setMemberFollow, type MemberProfile } from "./member-profile-api";
import { useMemberFollow } from "./use-member-follow";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("react-native", () => ({ Alert: { alert: vi.fn() } }));
vi.mock("./member-profile-api", () => ({
  memberFollowErrorKey: (code: string) => `memberProfile.followErrors.${code}`,
  setMemberFollow: vi.fn(),
}));

const send = vi.mocked(setMemberFollow);
const alert = vi.mocked(Alert.alert);

function profileOf(patch: Partial<MemberProfile> = {}): MemberProfile {
  return {
    userId: "u2",
    username: "alice",
    displayName: "Alice",
    avatarUrl: null,
    bio: null,
    flair: null,
    country: null,
    rankSlug: null,
    self: false,
    following: false,
    ...patch,
  };
}

type Answer = Awaited<ReturnType<typeof setMemberFollow>>;

/** A request that answers when the test says so. */
function heldRequest() {
  let answer: (result: Answer) => void = () => {};
  send.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  return (result: Answer) => act(async () => answer(result));
}

function renderFollow(initial: MemberProfile | null) {
  return renderHook(({ profile }) => useMemberFollow(profile), {
    initialProps: { profile: initial },
  });
}

beforeEach(() => {
  send.mockReset();
  alert.mockReset();
});

describe("useMemberFollow", () => {
  it("knows nothing until the profile arrives, then starts from it", () => {
    const { result, rerender } = renderFollow(null);
    expect(result.current.following).toBeNull();

    rerender({ profile: profileOf({ following: true }) });
    expect(result.current.following).toBe(true);
  });

  it("starts over from the profile of another member", () => {
    const { result, rerender } = renderFollow(profileOf({ following: true }));
    rerender({
      profile: profileOf({ userId: "u3", username: "bob", following: false }),
    });
    expect(result.current.following).toBe(false);
  });

  it("shows the opposite at once, asks for it, and keeps it once answered", async () => {
    const answer = heldRequest();
    const { result } = renderFollow(profileOf());

    act(() => result.current.press());
    expect(result.current.following).toBe(true);
    expect(send).toHaveBeenCalledWith("alice", true);

    await answer({ following: true });
    expect(result.current.following).toBe(true);
    expect(alert).not.toHaveBeenCalled();
  });

  it("asks to unfollow a member shown as followed", async () => {
    const answer = heldRequest();
    const { result } = renderFollow(profileOf({ following: true }));

    act(() => result.current.press());
    expect(result.current.following).toBe(false);
    expect(send).toHaveBeenCalledWith("alice", false);
    await answer({ following: false });
    expect(result.current.following).toBe(false);
  });

  it("puts the state before the press back and says why when it failed", async () => {
    const answer = heldRequest();
    const { result } = renderFollow(profileOf());

    act(() => result.current.press());
    await answer({ error: "rateLimited" });

    expect(result.current.following).toBe(false);
    expect(alert).toHaveBeenCalledExactlyOnceWith(
      "memberProfile.followErrors.rateLimited",
    );
  });

  it("ignores a press while a request is on its way, and takes the next one after", async () => {
    const answer = heldRequest();
    const { result } = renderFollow(profileOf());

    act(() => result.current.press());
    act(() => result.current.press());
    expect(send).toHaveBeenCalledOnce();
    expect(result.current.following).toBe(true);

    await answer({ following: true });
    heldRequest();
    act(() => result.current.press());
    expect(send).toHaveBeenLastCalledWith("alice", false);
  });

  it("sends nothing while the follow state is unknown", () => {
    const { result } = renderFollow(profileOf({ following: null }));
    act(() => result.current.press());
    expect(send).not.toHaveBeenCalled();
    expect(result.current.following).toBeNull();
  });

  it("is not followed once cleared", () => {
    const { result } = renderFollow(profileOf({ following: true }));
    act(() => result.current.clear());
    expect(result.current.following).toBe(false);
  });

  it("stays unknown when cleared, so an older server still gets no button", () => {
    const { result } = renderFollow(profileOf({ following: null }));
    act(() => result.current.clear());
    expect(result.current.following).toBeNull();
  });

  it.each<[string, Answer]>([
    ["a success", { following: true }],
    ["a failure", { error: "notFound" }],
  ])(
    "drops %s that answers a press from before it was cleared",
    async (_, late) => {
      const answer = heldRequest();
      const { result } = renderFollow(profileOf());

      act(() => result.current.press());
      act(() => result.current.clear());
      await answer(late);

      expect(result.current.following).toBe(false);
      expect(alert).not.toHaveBeenCalled();
    },
  );
});
