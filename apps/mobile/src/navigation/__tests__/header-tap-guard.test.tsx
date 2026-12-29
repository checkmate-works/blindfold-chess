import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CloseIconButton } from "../CloseIconButton";
import { HeaderIconButton } from "../HeaderIconButton";

type PressableProps = {
  children: ReactNode;
  accessibilityLabel: string;
  onPress: () => void;
};

vi.mock("react-native", () => ({
  Animated: { View: ({ children }: { children: ReactNode }) => children },
  Platform: { OS: "ios" },
  Pressable: ({ children, accessibilityLabel, onPress }: PressableProps) => (
    <button aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ),
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-native-screens/experimental", () => ({
  ScrollToTopGuard: ({ children }: { children: ReactNode }) => (
    <div data-testid="scroll-to-top-guard">{children}</div>
  ),
}));
vi.mock("@react-native-vector-icons/ionicons", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../components/UnreadDot", () => ({ UnreadDot: () => null }));
vi.mock("../../lib/use-pop-on-rise", () => ({ usePopOnRise: () => 1 }));
vi.mock("../../theme", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../theme")>()),
  useTheme: () => ({ colors: {} }),
}));

afterEach(cleanup);

// What iOS does with the tap cannot be seen here. This holds the part that
// is ours: the buttons shared by the headers stand inside the guard.
it.each([
  {
    name: "HeaderIconButton",
    draw: (onPress: () => void) => (
      <HeaderIconButton
        icon="swap-vertical"
        accessibilityLabel="flip"
        onPress={onPress}
      />
    ),
  },
  {
    name: "CloseIconButton",
    draw: (onPress: () => void) => (
      <CloseIconButton onPress={onPress} testID="close" />
    ),
  },
])(
  "keeps a press on $name from scrolling the screen to its top",
  ({ draw }) => {
    const onPress = vi.fn();
    render(draw(onPress));

    const button = screen.getByRole("button");
    expect(screen.getByTestId("scroll-to-top-guard").contains(button)).toBe(
      true,
    );

    fireEvent.click(button);
    expect(onPress).toHaveBeenCalledOnce();
  },
);
