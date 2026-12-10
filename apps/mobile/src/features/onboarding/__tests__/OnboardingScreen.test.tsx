import { useImperativeHandle, type ReactNode, type Ref } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OnboardingScreen } from "../../../screens/OnboardingScreen";

const WIDTH = 390;

// Exercise the real screen's state and exit contract without native layout.
// The pager's `scrollTo` answers with the scroll event a real one would
// send, so "Next" moves the page the same way a swipe does.
vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: WIDTH, height: 844, fontScale: 1 }),
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  View: ({
    children,
    testID,
    accessibilityLabel,
    accessibilityElementsHidden,
  }: {
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    accessibilityElementsHidden?: boolean;
  }) => (
    <div
      data-testid={testID}
      aria-label={accessibilityLabel}
      aria-hidden={accessibilityElementsHidden}
    >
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
  ScrollView: ({
    children,
    onScroll,
    ref,
  }: {
    children?: ReactNode;
    onScroll: (event: {
      nativeEvent: { contentOffset: { x: number } };
    }) => void;
    ref: Ref<{ scrollTo: (to: { x: number }) => void }>;
  }) => {
    useImperativeHandle(ref, () => ({
      scrollTo: ({ x }) => onScroll({ nativeEvent: { contentOffset: { x } } }),
    }));
    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { current: number; total: number }) =>
      values ? `${key} ${values.current}/${values.total}` : key,
  }),
}));
vi.mock("../../../theme", () => ({
  useTheme: () => ({ colors: {} }),
  fontWeight: {},
  spacing: {},
  touchTarget: {},
}));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({
  default: () => null,
}));
vi.mock("expo-symbols", () => ({ SymbolView: () => null }));
vi.mock("../../../navigation/tab-icons", () => ({
  TAB_ICONS: {
    practice: { sf: {}, material: "" },
    dojo: { sf: {}, material: "" },
    play: { sf: {}, material: "" },
    mypage: { sf: {}, material: "" },
  },
}));
vi.mock("../DeviceFrame", () => ({
  DeviceFrame: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("../SlidePreview", () => ({
  SlidePreview: ({ slide }: { slide: string }) => <span>{slide}-preview</span>,
}));
vi.mock("../../../components/PageDots", () => ({
  PageDots: ({
    testID,
    accessibilityLabel,
  }: {
    testID: string;
    accessibilityLabel: string;
  }) => <div data-testid={testID} aria-label={accessibilityLabel} />,
}));
vi.mock("../../../components/Screen", () => ({
  Screen: ({
    children,
    footer,
  }: {
    children: ReactNode;
    footer?: ReactNode;
  }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));
vi.mock("../../../components/BottomBar", () => ({
  BottomBar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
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
const hasButton = (key: string) =>
  screen.queryByRole("button", { name: `onboarding.${key}` }) !== null;
const progress = () =>
  screen.getByTestId("onboarding-progress").getAttribute("aria-label");
const shown = (slide: string) =>
  screen
    .getByTestId(`onboarding-slide-${slide}`)
    .getAttribute("aria-hidden") === "false";
function toLastSlide(count: number) {
  for (let index = 1; index < count; index++) click("next");
}

describe("onboarding introduction", () => {
  it("opens on the practice slide with Skip and Next", () => {
    render(<OnboardingScreen guest onExit={vi.fn()} />);
    expect(progress()).toBe("onboarding.progress 1/4");
    expect(shown("practice")).toBe(true);
    expect(shown("dojo")).toBe(false);
    expect(screen.queryByText("practice-preview")).not.toBeNull();
    expect(hasButton("skip")).toBe(true);
    expect(hasButton("next")).toBe(true);
  });

  it("moves a slide on with Next", () => {
    render(<OnboardingScreen guest onExit={vi.fn()} />);
    click("next");
    expect(progress()).toBe("onboarding.progress 2/4");
    expect(shown("dojo")).toBe(true);
    expect(shown("practice")).toBe(false);
    click("next");
    expect(shown("play")).toBe(true);
  });

  it.each([0, 1, 2])("skips from slide %i without a tour", async (page) => {
    const onExit = vi.fn();
    render(<OnboardingScreen guest onExit={onExit} />);
    toLastSlide(page + 1);
    await act(async () => click("skip"));
    expect(onExit).toHaveBeenCalledExactlyOnceWith("skip");
  });

  describe("for a guest", () => {
    it("ends on the account slide, which offers sign-up in place of Next", async () => {
      const onExit = vi.fn();
      render(<OnboardingScreen guest onExit={onExit} />);
      toLastSlide(4);
      expect(progress()).toBe("onboarding.progress 4/4");
      expect(shown("account")).toBe(true);
      expect(hasButton("next")).toBe(false);
      expect(hasButton("skip")).toBe(false);
      await act(async () => click("signUp"));
      expect(onExit).toHaveBeenCalledExactlyOnceWith("sign-up");
    });

    it("can start without an account from the last slide", async () => {
      const onExit = vi.fn();
      render(<OnboardingScreen guest onExit={onExit} />);
      toLastSlide(4);
      await act(async () => click("startAsGuest"));
      expect(onExit).toHaveBeenCalledExactlyOnceWith("home");
    });

    it.each([1, 2, 3, 4])(
      "offers sign-in on slide %i of 4",
      async (slideNumber) => {
        const onExit = vi.fn();
        render(<OnboardingScreen guest onExit={onExit} />);
        toLastSlide(slideNumber);
        await act(async () => click("signIn"));
        expect(onExit).toHaveBeenCalledExactlyOnceWith("sign-in");
      },
    );
  });

  describe("for a player who is not a guest", () => {
    it("has three slides and no way into an account", async () => {
      const onExit = vi.fn();
      render(<OnboardingScreen guest={false} onExit={onExit} />);
      expect(progress()).toBe("onboarding.progress 1/3");
      expect(screen.queryByTestId("onboarding-slide-account")).toBeNull();
      expect(hasButton("signIn")).toBe(false);
      toLastSlide(3);
      expect(hasButton("skip")).toBe(false);
      expect(hasButton("startAsGuest")).toBe(false);
      expect(hasButton("signUp")).toBe(false);
      await act(async () => click("start"));
      expect(onExit).toHaveBeenCalledExactlyOnceWith("home");
    });
  });

  it("blocks every other way out while one is pending", async () => {
    let resolve!: () => void;
    const onExit = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    render(<OnboardingScreen guest onExit={onExit} />);
    toLastSlide(4);
    click("signUp");
    click("signUp");
    click("startAsGuest");
    click("signIn");
    expect(onExit).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
  });
});
