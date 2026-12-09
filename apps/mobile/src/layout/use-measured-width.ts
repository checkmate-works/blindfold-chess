import { useCallback, useState } from "react";
import type { LayoutChangeEvent } from "react-native";

/**
 * The laid-out width of the element given `onLayout`; `fallback` until it
 * is laid out.
 *
 * For a part whose size follows the room its parent gives it (a board in a
 * column, a page in a sheet) rather than the window: the room is what it
 * actually has, whatever the window, column or sheet around it. Pass a
 * fallback that is close to the final width (usually `useContentWidth()`)
 * so the first frame does not jump.
 */
export function useMeasuredWidth(fallback: number): {
  width: number;
  onLayout: (event: LayoutChangeEvent) => void;
} {
  const [measured, setMeasured] = useState<number | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setMeasured(event.nativeEvent.layout.width);
  }, []);
  return { width: measured ?? fallback, onLayout };
}
