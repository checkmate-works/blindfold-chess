import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LikeToggle } from "./LikeButton";
import type { UseLike } from "./use-like";

vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    testID,
    accessibilityLabel,
    accessibilityElementsHidden,
    disabled,
    onPress,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
    disabled?: boolean;
    onPress?: () => void;
  }) => (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityElementsHidden || undefined}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  borderRadius: {},
  controlLabel: {},
  controlSize: {},
  fontSize: {},
  spacing: {},
}));
vi.mock("../../components/Skeleton", () => ({
  SkeletonBlock: () => <span data-testid="skeleton" />,
}));

const like: UseLike = {
  available: true,
  state: undefined,
  loading: true,
  pending: false,
  press: vi.fn(),
};
vi.mock("./use-like", () => ({ useLike: () => like }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const target = { kind: "puzzle", id: "p1" } as const;

describe("LikeToggle", () => {
  it("takes no press and shows no count until the state is read", () => {
    Object.assign(like, { loading: true, state: undefined });
    render(<LikeToggle target={target} testID="like" />);

    const button = screen.getByTestId("like");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByTestId("skeleton")).toBeTruthy();
    expect(button.querySelector("[data-icon]")?.getAttribute("data-icon")).toBe(
      "heart-outline",
    );

    fireEvent.click(button);
    expect(like.press).not.toHaveBeenCalled();
  });

  it("shows the count in place of the skeleton once read, and takes a press", () => {
    Object.assign(like, {
      loading: false,
      state: { liked: true, likeCount: 7 },
    });
    render(<LikeToggle target={target} testID="like" />);

    const button = screen.getByTestId("like");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-hidden")).toBeNull();
    expect(screen.queryByTestId("skeleton")).toBeNull();
    expect(screen.getByText("7")).toBeTruthy();
    expect(button.querySelector("[data-icon]")?.getAttribute("data-icon")).toBe(
      "heart",
    );

    fireEvent.click(button);
    expect(like.press).toHaveBeenCalledOnce();
  });
});
