import { act, render } from "@testing-library/react";
import { useLayoutEffect } from "react";
import type { ViewInstance } from "react-native";
import { describe, expect, it, vi } from "vitest";

import { obscuredHeight } from "../geometry";
import {
  SpotlightProvider,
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
function OpenPage() {
  useSpotlightRequest({
    targetId: TARGET,
    sheetContentHeight: SHEET_HEIGHT,
  });
  return null;
}

function renderScreens(below: boolean, onTop?: boolean) {
  const tree = (b: boolean, t?: boolean) => (
    <SpotlightProvider>
      <SetupScreen enabled={b} name="below" />
      {t !== undefined && <SetupScreen enabled={t} name="top" />}
      <LiftProbe />
      <OpenPage />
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
});
