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
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../../theme", () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock("../../../components/StaticBoard", () => ({ StaticBoard: () => null }));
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

  it("shows three slides, supports back to the welcome, and starts untimed training", async () => {
    const onComplete = vi.fn();
    render(<OnboardingScreen onComplete={onComplete} />);
    click("intro.explain");
    expect(
      screen.getByText("onboarding.intro.overviewTitle"),
    ).toBeInTheDocument();
    click("back");
    expect(
      screen.getByRole("button", { name: "onboarding.intro.explain" }),
    ).toBeInTheDocument();
    click("intro.explain");
    click("intro.next");
    expect(
      screen.getByText("onboarding.intro.featuresTitle"),
    ).toBeInTheDocument();
    click("intro.next");
    expect(
      screen.getByText("onboarding.intro.exerciseTitle"),
    ).toBeInTheDocument();
    click("back");
    expect(
      screen.getByText("onboarding.intro.featuresTitle"),
    ).toBeInTheDocument();
    click("intro.next");
    expect(onComplete).not.toHaveBeenCalled();
    await act(async () => click("intro.tryPractice"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({
      kind: "training",
      practice: "coordinate-quiz",
    });
  });

  it.each([0, 1, 2, 3])("allows skipping from page %i", async (page) => {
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
    click("intro.tryPractice");
    click("intro.tryPractice");
    click("skip");
    click("back");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText("onboarding.intro.exerciseTitle"),
    ).toBeInTheDocument();
    await act(async () => resolve());
  });
});
