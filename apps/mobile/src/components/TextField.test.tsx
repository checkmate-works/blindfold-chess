/**
 * The ref a form passes to `TextField` is the text input itself: forms use it
 * to move to the next field from the keyboard's return key.
 */
import { createRef, type Ref } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { TextInputInstance } from "react-native";
import { describe, expect, it, vi } from "vitest";

import { TextField } from "./TextField";

vi.mock("react-native", async () => ({
  ...(await import("../test-support/react-native-mock")).reactNativeMock,
  TextInput: ({
    ref,
    accessibilityLabel,
    onFocus,
  }: {
    ref?: Ref<HTMLInputElement>;
    accessibilityLabel?: string;
    onFocus?: () => void;
  }) => <input ref={ref} aria-label={accessibilityLabel} onFocus={onFocus} />,
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("../lib/live-region", () => ({ useLiveRegion: () => ({}) }));
vi.mock("../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));

describe("TextField", () => {
  it("hands the caller's ref to the text input", () => {
    const ref = createRef<TextInputInstance>();
    render(<TextField ref={ref} label="Password" />);

    act(() => ref.current?.focus());

    expect(document.activeElement).toBe(screen.getByLabelText("Password"));
  });

  it("still tells the caller about focus", () => {
    const onFocus = vi.fn();
    render(<TextField label="Password" onFocus={onFocus} />);

    fireEvent.focus(screen.getByLabelText("Password"));

    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});
