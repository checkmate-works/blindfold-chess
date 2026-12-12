import { act, render } from "@testing-library/react";
import { useContext, useLayoutEffect, useRef } from "react";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import { describe, expect, it, vi } from "vitest";

import type { SheetPlacement } from "../../../../components/sheet-frame";
import { centredObscuredHeight, obscuredHeight } from "../geometry";
import {
  SpotContext,
  SpotlightProvider,
  useScrimRef,
  useSpotlightRequest,
  useSpotlightStage,
  useSpotlightTarget,
} from "../SpotlightProvider";

vi.mock("react-native", () => ({
  Keyboard: { addListener: () => ({ remove: () => {} }) },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

const TARGET = "target";
const SHEET_HEIGHT = 200;
const LIFTED = obscuredHeight(SHEET_HEIGHT, 34);

/** A mounted view that reports a fixed place, as a laid-out view would. */
function fakeView(): ViewInstance {
  return {
    measureInWindow: (
      callback: (x: number, y: number, w: number, h: number) => void,
    ) => callback(0, 0, 100, 40),
  } as unknown as ViewInstance;
}

/**
 * A setup screen in miniature: one target and the stage, both registered
 * only while `enabled`, with the stage's lift written out to read back.
 */
function SetupScreen({ enabled, name }: { enabled: boolean; name: string }) {
  const target = useSpotlightTarget(TARGET, { enabled });
  const stage = useSpotlightStage({ enabled });
  // Stands in for spreading the refs onto native views.
  useLayoutEffect(() => {
    target.ref.current = fakeView();
    stage.ref.current = fakeView();
  }, [target.ref, stage.ref]);
  return <span data-testid={`lift-${name}`}>{stage.lift}</span>;
}

/**
 * The provider's lift as any enabled stage receives it, so a test can tell
 * the provider's decision apart from a disabled stage's own 0.
 */
function LiftProbe() {
  const { lift } = useSpotlightStage();
  return <span data-testid="lift-provider">{lift}</span>;
}

/** An open help page pointing at `TARGET`. */
function OpenPage({ placement = "bottom" }: { placement?: SheetPlacement }) {
  useSpotlightRequest({
    targetId: TARGET,
    sheetContentHeight: SHEET_HEIGHT,
    sheetPlacement: placement,
  });
  return null;
}

function renderScreens(
  below: boolean,
  onTop?: boolean,
  placement?: SheetPlacement,
) {
  const tree = (b: boolean, t?: boolean) => (
    <SpotlightProvider>
      <SetupScreen enabled={b} name="below" />
      {t !== undefined && <SetupScreen enabled={t} name="top" />}
      <LiftProbe />
      <OpenPage placement={placement} />
    </SpotlightProvider>
  );
  const view = render(tree(below, onTop));
  return {
    ...view,
    lift: (name: string) => view.getByTestId(`lift-${name}`).textContent,
    update: (b: boolean, t?: boolean) => view.rerender(tree(b, t)),
  };
}

describe("spotlight registration", () => {
  it("lifts the stage of an enabled screen whose target a page asks for", () => {
    const screens = renderScreens(true);
    expect(screens.lift("provider")).toBe(String(LIFTED));
    expect(screens.lift("below")).toBe(String(LIFTED));
  });

  it("does not answer a request with the target of a screen that is not enabled", () => {
    // A setup that spotlights nothing pushed over one that does, now out of
    // sight: neither holds the target, so the page opens plain.
    const screens = renderScreens(false, false);
    expect(screens.lift("provider")).toBe("0");
    expect(screens.lift("below")).toBe("0");
    expect(screens.lift("top")).toBe("0");
  });

  it("withdraws a registration when the screen stops being enabled", () => {
    const screens = renderScreens(true);
    expect(screens.lift("below")).toBe(String(LIFTED));
    act(() => screens.update(false));
    expect(screens.lift("provider")).toBe("0");
    expect(screens.lift("below")).toBe("0");
  });

  it("measures an open page again once the screen is enabled again", () => {
    const screens = renderScreens(false);
    expect(screens.lift("provider")).toBe("0");
    act(() => screens.update(true));
    expect(screens.lift("provider")).toBe(String(LIFTED));
    expect(screens.lift("below")).toBe(String(LIFTED));
  });

  it("lifts the stage above a centred card, which covers the window from its middle down", () => {
    const screens = renderScreens(true, undefined, "centred");
    const lifted = String(centredObscuredHeight(844, SHEET_HEIGHT));
    expect(screens.lift("provider")).toBe(lifted);
    expect(screens.lift("below")).toBe(lifted);
  });
});

describe("a target in a scroll view", () => {
  /** A view resting at `y` in the window and `contentY` in its scroll view. */
  function viewAt(y: number, contentY: number): ViewInstance {
    return {
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void,
      ) => callback(0, y, 100, 40),
      measureLayout: (
        _relativeTo: unknown,
        onSuccess: (x: number, y: number, w: number, h: number) => void,
      ) => onSuccess(0, contentY, 100, 40),
    } as unknown as ViewInstance;
  }

  /** The scrim, covering the whole (mocked) window. */
  const windowView = {
    measureInWindow: (
      callback: (x: number, y: number, w: number, h: number) => void,
    ) => callback(0, 0, 390, 844),
  } as unknown as ViewInstance;

  function ScrollScreen({
    targetY,
    scrollTo,
  }: {
    targetY: number;
    scrollTo: (options: { y: number }) => void;
  }) {
    const scrollView = useRef<ScrollViewInstance>({
      getInnerViewRef: () => ({}),
      scrollTo,
    } as unknown as ScrollViewInstance);
    const target = useSpotlightTarget(TARGET, { scrollView });
    const stage = useSpotlightStage();
    const scrim = useScrimRef();
    useLayoutEffect(() => {
      target.ref.current = viewAt(targetY, 600);
      stage.ref.current = fakeView();
      if (scrim) scrim.current = windowView;
    }, [target.ref, stage.ref, scrim, targetY]);
    return null;
  }

  /** Whether the scrim has a hole to draw. */
  function SpotProbe() {
    const spot = useContext(SpotContext);
    return <span data-testid="spot">{spot ? "hole" : "none"}</span>;
  }

  function renderScrollScreen(targetY: number) {
    const scrollTo = vi.fn();
    const view = render(
      <SpotlightProvider>
        <ScrollScreen targetY={targetY} scrollTo={scrollTo} />
        <SpotProbe />
        <OpenPage />
      </SpotlightProvider>,
    );
    return { scrollTo, spot: () => view.getByTestId("spot").textContent };
  }

  it("scrolls a target resting under the sheet to the top of its scroll view", async () => {
    const { scrollTo } = renderScrollScreen(800);
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ y: 584, animated: false }),
    );
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it("leaves a target already in sight where it is", async () => {
    const { scrollTo, spot } = renderScrollScreen(100);
    await vi.waitFor(() => expect(spot()).toBe("hole"));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
