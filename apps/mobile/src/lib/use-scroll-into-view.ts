import { useCallback, useRef, type RefObject } from "react";
import type {
  LayoutChangeEvent,
  ScrollViewInstance,
  ViewInstance,
} from "react-native";

import { spacing } from "../theme";

/** Kept clear between the view brought into sight and the page's edges. */
const MARGIN = spacing.md;

/**
 * A scrolling page that can bring one view inside it into sight: a link to
 * one comment opens the page on it.
 *
 * @description
 * `scrollIntoView` scrolls by as little as brings `view` wholly into sight, a
 * margin clear of the edges, or its top to the top when it is taller than the
 * screen: the least scroll keeps as much of what is above it (a game's board,
 * the comment a reply answers) in sight as the screen allows. It is meant for
 * a page still at its top, and does nothing for `null` or a view that cannot
 * be measured against the page.
 *
 * ```tsx
 * <ScrollView ref={scrollRef} onLayout={onScrollViewLayout}>
 * ```
 */
export function useScrollIntoView(): {
  readonly scrollRef: RefObject<ScrollViewInstance | null>;
  readonly onScrollViewLayout: (event: LayoutChangeEvent) => void;
  readonly scrollIntoView: (view: ViewInstance | null) => void;
} {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportHeight = useRef(0);

  const onScrollViewLayout = useCallback((event: LayoutChangeEvent) => {
    viewportHeight.current = event.nativeEvent.layout.height;
  }, []);

  const scrollIntoView = useCallback((view: ViewInstance | null) => {
    const scrollView = scrollRef.current;
    const content = scrollView?.getInnerViewRef();
    if (!view || !scrollView || !content) return;
    view.measureLayout(content, (_x, top, _width, height) => {
      const fromTop = top - MARGIN;
      const fromBottom = top + height + MARGIN - viewportHeight.current;
      scrollView.scrollTo({
        y: Math.max(0, Math.min(fromTop, fromBottom)),
        animated: true,
      });
    });
  }, []);

  return { scrollRef, onScrollViewLayout, scrollIntoView };
}
