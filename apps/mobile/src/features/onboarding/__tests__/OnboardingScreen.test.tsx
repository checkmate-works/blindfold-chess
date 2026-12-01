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
  View: ({
    children,
    testID,
    accessibilityLabel,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
  }) => (
    <div data-testid={testID} aria-label={accessibilityLabel}>
      {children}
    </div>
  ),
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
  useTranslation: () => ({
    t: (key: string, values?: { current: number; total: number }) =>
      values ? `${key} ${values.current}/${values.total}` : key,
    i18n: { language: "ja" },
  }),
}));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  controlSize: { lg: { minHeight: 52, paddingVertical: 15 } },
}));
vi.mock("../../square-colors/components/HowToPlayDemo", () => ({
  HowToPlayDemo: () => <span>square-colors-demo</span>,
}));
vi.mock("../../route-planner/components/HowToPlayDemo", () => ({
  HowToPlayDemo: () => <span>route-planner-demo</span>,
}));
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
const heading = () => screen.getByRole("heading").textContent;
const hasButton = (key: string) =>
  screen.queryByRole("button", { name: `onboarding.${key}` }) !== null;
function lastSlide() {
  click("intro.explain");
  click("intro.toRanks");
  click("intro.toAi");
}
const progress = () =>
  screen.getByTestId("onboarding-progress").getAttribute("aria-label");

describe("onboarding introduction", () => {
  it("opens on the welcome heading with one sentence under it", () => {
    render(<OnboardingScreen onComplete={vi.fn()} />);
    expect(heading()).toBe("onboarding.intro.title");
    expect(screen.queryByText("onboarding.intro.body")).not.toBeNull();
    expect(hasButton("back")).toBe(false);
  });

  it("lets the player start without reading slides, on home", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    await act(async () => click("intro.start"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ kind: "home" });
  });

  it("shows four slides, one dot each, and preserves the selected practice when returning", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    expect(screen.getByTestId("onboarding-progress").children).toHaveLength(4);
    expect(progress()).toBe("onboarding.intro.progress 1/4");
    click("intro.explain");
    expect(heading()).toContain("exerciseTitle");
    expect(progress()).toBe("onboarding.intro.progress 2/4");
    click("back");
    expect(hasButton("intro.explain")).toBe(true);
    click("intro.explain");
    expect(screen.queryByText("square-colors-demo")).not.toBeNull();
    fireEvent.click(
      screen.getByRole("radio", { name: "practice.routePlanner.title" }),
    );
    expect(
      screen.queryByText("onboarding.intro.routePlannerBody"),
    ).not.toBeNull();
    expect(screen.queryByText("route-planner-demo")).not.toBeNull();
    click("intro.toRanks");
    expect(heading()).toContain("ranksTitle");
    click("intro.toAi");
    expect(heading()).toContain("aiTitle");
    expect(progress()).toBe("onboarding.intro.progress 4/4");
    click("back");
    click("back");
    expect(
      screen
        .getByRole("radio", { name: "practice.routePlanner.title" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(onComplete).not.toHaveBeenCalled();
    await act(async () => click("intro.startPractice"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "practice-setup",
      practice: "route-planner",
    });
  });

  it("opens the square colours setup by default", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    click("intro.explain");
    await act(async () => click("intro.startPractice"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "practice-setup",
      practice: "square-colors",
    });
  });

  it("opens the dojo from the rank slide", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    click("intro.explain");
    click("intro.toRanks");
    await act(async () => click("intro.openDojo"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ kind: "dojo" });
  });

  it("opens AI setup from the last slide", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    lastSlide();
    await act(async () => click("intro.playAi"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ kind: "ai-game" });
  });

  it("finishes on home from the last slide, which has no Skip", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    lastSlide();
    expect(hasButton("skip")).toBe(false);
    await act(async () => click("intro.finish"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ kind: "home" });
  });

  it.each([0, 1, 2])("allows skipping from slide %i", async (page) => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    const forward = ["intro.explain", "intro.toRanks"];
    for (let index = 0; index < page; index++) click(forward[index]);
    await act(async () => click("skip"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(null);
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
    click("intro.finish");
    click("back");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading")).not.toBeNull();
    await act(async () => resolve());
  });
});
