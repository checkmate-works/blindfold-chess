import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OnboardingScreen } from "../../../screens/OnboardingScreen";

// Exercise the real screen's state and completion contract without native layout.
vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  Image: () => null,
  Pressable: ({
    children,
    onPress,
    accessibilityState,
  }: {
    children: ReactNode;
    onPress: () => void;
    accessibilityState: { checked: boolean };
  }) => (
    <button
      role="radio"
      aria-checked={accessibilityState.checked}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({
    children,
    accessibilityRole,
  }: {
    children?: ReactNode;
    accessibilityRole?: string;
  }) => (
    <span role={accessibilityRole === "header" ? "heading" : undefined}>
      {children}
    </span>
  ),
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ja" } }),
}));
vi.mock("../../../theme", () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock("@expo/vector-icons/FontAwesome5", () => ({ default: () => null }));
vi.mock("../../dojo/BeltBadge", () => ({ BeltBadge: () => null }));
vi.mock("../constants/mentor", () => ({ MENTOR: { avatar: 1 } }));
vi.mock("../../../components/Button", () => ({
  Button: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {title}
    </button>
  ),
}));

afterEach(cleanup);
const click = (key: string) =>
  fireEvent.click(screen.getByRole("button", { name: `onboarding.${key}` }));
function lastSlide() {
  click("intro.explain");
  click("intro.next");
  click("intro.next");
  click("intro.next");
}

describe("onboarding introduction", () => {
  it("lets the player start without reading slides", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    await act(async () => click("intro.start"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "practice-list",
    });
  });

  it("shows four slides and preserves the selected practice when returning", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    click("intro.explain");
    expect(screen.getByRole("heading")).toHaveTextContent("overviewTitle");
    click("back");
    expect(
      screen.getByRole("button", { name: "onboarding.intro.explain" }),
    ).toBeInTheDocument();
    click("intro.explain");
    click("intro.next");
    expect(screen.getByRole("heading")).toHaveTextContent("exerciseTitle");
    fireEvent.click(
      screen.getByRole("radio", { name: "practice.routePlanner.title" }),
    );
    expect(
      screen.getByText("onboarding.intro.routePlannerBody"),
    ).toBeInTheDocument();
    click("intro.next");
    expect(screen.getByRole("heading")).toHaveTextContent("ranksTitle");
    click("intro.next");
    expect(screen.getByRole("heading")).toHaveTextContent("aiTitle");
    click("back");
    click("back");
    expect(
      screen.getByRole("radio", { name: "practice.routePlanner.title" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(onComplete).not.toHaveBeenCalled();
    await act(async () => click("intro.tryPractice"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "training",
      practice: "route-planner",
    });
  });

  it("starts the default square colours training", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    click("intro.explain");
    click("intro.next");
    await act(async () => click("intro.tryPractice"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "training",
      practice: "square-colors",
    });
  });

  it("opens AI setup from the last slide", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    lastSlide();
    await act(async () => click("intro.playAi"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ kind: "ai-game" });
  });

  it.each([0, 1, 2, 3, 4])("allows skipping from page %i", async (page) => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    if (page > 0) click("intro.explain");
    for (let index = 1; index < page; index++) click("intro.next");
    await act(async () => click("skip"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("offers the catalogue after the explanation", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    lastSlide();
    await act(async () => click("browsePractices"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "practice-list",
    });
  });

  it("blocks further navigation while completion is pending", async () => {
    let resolve!: () => void;
    const onComplete = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    render(<OnboardingScreen onComplete={onComplete} />);
    lastSlide();
    click("intro.playAi");
    click("intro.playAi");
    click("skip");
    click("back");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading")).toBeInTheDocument();
    await act(async () => resolve());
  });
});
