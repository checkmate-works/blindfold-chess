import { Alert } from "react-native";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { showAuthPrompt } from "../account/auth-prompt";
import type { LikeWriteResult } from "./likes-api";
import { useLikePress } from "./use-like-press";

vi.mock("expo-router", () => {
  const router = {};
  return { useRouter: () => router };
});
vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock("react-native", () => ({ Alert: { alert: vi.fn() } }));
vi.mock("../account/auth-prompt", () => ({ showAuthPrompt: vi.fn() }));

const row = { id: "r1", liked: false, likeCount: 2 };

/** A write that answers when the test says so. */
function heldWrite() {
  let answer: (result: LikeWriteResult) => void = () => {};
  const send = vi.fn(
    (_want: boolean) =>
      new Promise<LikeWriteResult>((resolve) => {
        answer = resolve;
      }),
  );
  return {
    send,
    answer: (result: LikeWriteResult) => act(async () => answer(result)),
  };
}

beforeEach(() => {
  vi.mocked(Alert.alert).mockReset();
  vi.mocked(showAuthPrompt).mockReset();
});

describe("useLikePress", () => {
  it("changes the row at once, then takes the server's answer", async () => {
    const { send, answer } = heldWrite();
    const setLike = vi.fn();
    const { result } = renderHook(() => useLikePress());

    result.current(row, send, setLike);
    expect(send).toHaveBeenCalledWith(true);
    expect(setLike).toHaveBeenLastCalledWith(true, 3);

    await answer({ liked: true, likeCount: 7 });
    expect(setLike).toHaveBeenLastCalledWith(true, 7);
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("takes a like back, and never counts below zero", () => {
    const { send } = heldWrite();
    const setLike = vi.fn();
    const { result } = renderHook(() => useLikePress());

    result.current({ id: "r1", liked: true, likeCount: 0 }, send, setLike);
    expect(send).toHaveBeenCalledWith(false);
    expect(setLike).toHaveBeenLastCalledWith(false, 0);
  });

  it("lets a second press on the same row wait for the first one's answer", async () => {
    const first = heldWrite();
    const again = heldWrite();
    const other = heldWrite();
    const { result } = renderHook(() => useLikePress());

    result.current(row, first.send, vi.fn());
    result.current(row, again.send, vi.fn());
    result.current({ ...row, id: "r2" }, other.send, vi.fn());
    expect(again.send).not.toHaveBeenCalled();
    expect(other.send).toHaveBeenCalledOnce();

    await first.answer("failed");
    result.current(row, again.send, vi.fn());
    expect(again.send).toHaveBeenCalledOnce();
  });

  it.each([
    ["signedOut", "signedOut"],
    ["profileRequired", "username"],
  ] as const)(
    "puts the row back on %s and asks for what is missing",
    async (failure, prompt) => {
      const { send, answer } = heldWrite();
      const setLike = vi.fn();
      const { result } = renderHook(() => useLikePress());

      result.current(row, send, setLike);
      await answer(failure);
      expect(setLike).toHaveBeenLastCalledWith(false, 2);
      expect(vi.mocked(showAuthPrompt).mock.calls[0][0]).toBe(prompt);
      expect(Alert.alert).not.toHaveBeenCalled();
    },
  );

  it("puts the row back on any other failure and says so", async () => {
    const { send, answer } = heldWrite();
    const setLike = vi.fn();
    const { result } = renderHook(() => useLikePress());

    result.current(row, send, setLike);
    await answer("failed");
    expect(setLike).toHaveBeenLastCalledWith(false, 2);
    expect(Alert.alert).toHaveBeenCalledWith("likes.failed");
  });
});
