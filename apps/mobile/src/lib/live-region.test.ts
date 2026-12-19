import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "ios" }));
const announce = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => ({
  Platform: platform,
  AccessibilityInfo: { announceForAccessibilityWithOptions: announce },
}));

import { useLiveRegion } from "./live-region";

type HookProps = {
  message: string | null;
  options?: Parameters<typeof useLiveRegion>[1];
};

function render(initial: HookProps) {
  return renderHook(
    ({ message, options }: HookProps) => useLiveRegion(message, options),
    { initialProps: initial },
  );
}

beforeEach(() => {
  platform.OS = "ios";
  announce.mockReset();
});

describe("useLiveRegion", () => {
  it("returns the props that make the element a polite live region", () => {
    const { result, rerender } = render({ message: "a" });
    const first = result.current;
    expect(first).toEqual({ accessibilityLiveRegion: "polite" });
    rerender({ message: "b" });
    expect(result.current).toBe(first);
  });

  it("announces on iOS when the message changes", () => {
    const { rerender } = render({ message: null });
    rerender({ message: "Correct!" });
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("Correct!", { queue: true });
  });

  it("does not announce the same message twice", () => {
    const { rerender } = render({ message: null });
    rerender({ message: "Correct!" });
    rerender({ message: "Correct!" });
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("announces a message again after it went away and came back", () => {
    const { rerender } = render({ message: "Wrong" });
    rerender({ message: null });
    rerender({ message: "Wrong" });
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("Wrong", { queue: true });
  });

  it("never announces null or an empty message", () => {
    const { rerender } = render({ message: "a" });
    rerender({ message: null });
    rerender({ message: "" });
    expect(announce).not.toHaveBeenCalled();
  });

  it("does not announce the message it mounts with by default", () => {
    render({ message: "Placing pieces" });
    expect(announce).not.toHaveBeenCalled();
  });

  it("announces the message it mounts with when announceOnMount is set", () => {
    render({ message: "Wrong password", options: { announceOnMount: true } });
    expect(announce).toHaveBeenCalledWith("Wrong password", { queue: true });
  });

  it("does not announce an empty message on mount even with announceOnMount", () => {
    render({ message: null, options: { announceOnMount: true } });
    expect(announce).not.toHaveBeenCalled();
  });

  it("lets the caller turn queueing off", () => {
    const { rerender } = render({ message: "3", options: { queue: false } });
    rerender({ message: "2", options: { queue: false } });
    expect(announce).toHaveBeenCalledWith("2", { queue: false });
  });

  it("announces nothing on Android, whose live region reads the change itself", () => {
    platform.OS = "android";
    const { rerender } = render({
      message: "a",
      options: { announceOnMount: true },
    });
    rerender({ message: "b" });
    expect(announce).not.toHaveBeenCalled();
  });

  it("announces nothing on web", () => {
    platform.OS = "web";
    const { rerender } = render({ message: null });
    rerender({ message: "b" });
    expect(announce).not.toHaveBeenCalled();
  });
});
