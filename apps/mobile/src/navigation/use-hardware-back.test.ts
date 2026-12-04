import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useHardwareBack } from "./use-hardware-back";

const { listeners } = vi.hoisted(() => ({
  listeners: new Set<() => boolean>(),
}));

vi.mock("react-native", () => ({
  BackHandler: {
    addEventListener: (_event: string, listener: () => boolean) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  },
}));

afterEach(() => listeners.clear());

/** Android's back press: true when a listener took it. */
function pressBack(): boolean {
  return [...listeners].some((listener) => listener());
}

describe("useHardwareBack", () => {
  it("runs the handler and keeps the navigator from popping", () => {
    const onBack = vi.fn();
    renderHook(() => useHardwareBack(onBack, true));

    expect(pressBack()).toBe(true);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("leaves the press to the navigator while inactive", () => {
    const onBack = vi.fn();
    renderHook(() => useHardwareBack(onBack, false));

    expect(pressBack()).toBe(false);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("lets go of the press when it turns inactive or unmounts", () => {
    const onBack = vi.fn();
    const { rerender, unmount } = renderHook(
      ({ active }) => useHardwareBack(onBack, active),
      { initialProps: { active: true } },
    );

    rerender({ active: false });
    expect(pressBack()).toBe(false);

    rerender({ active: true });
    unmount();
    expect(pressBack()).toBe(false);
  });

  it("calls the newest handler without registering again", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(
      ({ onBack }) => useHardwareBack(onBack, true),
      { initialProps: { onBack: first } },
    );
    const registered = [...listeners];

    rerender({ onBack: second });
    pressBack();

    expect([...listeners]).toEqual(registered);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});
