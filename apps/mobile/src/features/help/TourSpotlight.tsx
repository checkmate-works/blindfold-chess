import { useIsFocused } from "expo-router";
import {
  createContext,
  useContext,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import {
  StyleSheet,
  View,
  type RefreshControlProps,
  type ScrollViewInstance,
} from "react-native";

import { TabScrollView } from "../../components/TabScrollView";
import { useSpotlightStage, useSpotlightTarget } from "./spotlight";

type TabTourContext = {
  enabled: boolean;
  scrollView: RefObject<ScrollViewInstance | null>;
};

const TabTourContext = createContext<TabTourContext | null>(null);

/**
 * A tab's entry screen whose tour points at its parts (`SCREEN_TOURS`,
 * `SCREEN_TOUR_TARGETS`): `TabScrollView` inside the spotlight's stage, with
 * the parts inside it wrapped in `TourTarget`.
 *
 * @description
 * The stage and the targets register only while the tab is in front. Every
 * tab stays mounted once visited, so a tab behind another would otherwise
 * keep its stage registered and the provider could measure the wrong
 * screen.
 *
 * While a page points at a part, the stage adds the strip the help sheet
 * covers as bottom padding (`lift`), which shortens the scroll view to end
 * at the sheet's top. That is what lets a part low in the content be
 * scrolled above the sheet: the provider scrolls a target that rests
 * outside the visible band to the top of the scroll view. The padding is
 * not animated, unlike a setup screen's footer: what it moves is under the
 * sheet.
 *
 * `refreshControl` is `TabScrollView`'s, for a tab that pulls to refresh.
 */
export function TabTourScrollView({
  children,
  refreshControl,
}: {
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const enabled = useIsFocused();
  const scrollView = useRef<ScrollViewInstance>(null);
  const stage = useSpotlightStage({ enabled });
  return (
    <TabTourContext.Provider value={{ enabled, scrollView }}>
      <View
        ref={stage.ref}
        onLayout={stage.onLayout}
        collapsable={false}
        style={[styles.stage, { paddingBottom: stage.lift }]}
      >
        <TabScrollView ref={scrollView} refreshControl={refreshControl}>
          {children}
        </TabScrollView>
      </View>
    </TabTourContext.Provider>
  );
}

/**
 * Marks `children` as the part of a `TabTourScrollView` that the tour page
 * carrying `id` (`SCREEN_TOUR_TARGETS`) points at. The wrapper is a plain
 * `View`, so it takes the place `children` would in the scroll view's
 * column, and the spotlight's hole is the box of everything inside it.
 */
export function TourTarget({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  const context = useContext(TabTourContext);
  const target = useSpotlightTarget(id, {
    enabled: context?.enabled ?? false,
    scrollView: context?.scrollView,
  });
  return (
    <View ref={target.ref} onLayout={target.onLayout} collapsable={false}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
  },
});
