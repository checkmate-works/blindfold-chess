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
  loading: true,
  liked: false,
  count: undefined,
  countLoading: true,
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
  it("takes no press and holds the count's place until the state is read", () => {
    Object.assign(like, {
      loading: true,
      liked: false,
      count: undefined,
      countLoading: true,
    });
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

  it("shows the page's count at once while the viewer's own like is read", () => {
    Object.assign(like, {
      loading: true,
      liked: false,
      count: 4,
      countLoading: false,
    });
    render(<LikeToggle target={target} likeCount={4} testID="like" />);

    const button = screen.getByTestId("like");
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.queryByTestId("skeleton")).toBeNull();
    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("shows the count once read, and takes a press", () => {
    Object.assign(like, {
      loading: false,
      liked: true,
      count: 7,
      countLoading: false,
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
