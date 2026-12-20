import { useFocusEffect } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme, fontSize, fontWeight, spacing } from "../theme";
import type { SheetFrame } from "./sheet-frame";

/**
 * The web build's `BottomSheet`: a `Modal` with a backdrop and the sheet's
 * title, body and footer, drawn with react-native-web's primitives.
 *
 * @description
 * The native `BottomSheet.tsx` hands its content to `@expo/ui`'s
 * `BottomSheet` and `RNHostView`, which are SwiftUI and Jetpack Compose views
 * with no web implementation: importing them in the web export throws
 * `Cannot find native module 'ExpoUI'` and leaves a blank page. Metro picks
 * this file over that one for `--platform web`, so the export
 * (`npx expo export --platform web`, used to look at layouts in a browser)
 * renders every screen that has a sheet.
 *
 * It is a stand-in for checking layouts and flows, not a third platform: it
 * takes the same props and exports the same API, and draws the sheet along
 * the bottom edge at the same 85% cap, but without the drag, the grabber or
 * the iPad's centred card, which only the native sheets have. A tap on the
 * backdrop and the Escape key (the `Modal`'s `onRequestClose` on the web)
 * close it through `onClose`, as the backdrop and the back button do on a
 * device; so does another screen taking the focus, as on a device.
 *
 * The height is capped with a percentage of the modal rather than the
 * window's height, so this file reads no window size; the sheet's width is
 * its own laid-out width.
 */

/**
 * The tall sheet's height, and the cap on a sheet sized to its content, as a
 * share of the screen: the same as the native sheet's.
 */
const TALL_HEIGHT = "85%";

/** The width of the sheet being rendered; `null` outside any `BottomSheet`. */
const SheetWidthContext = createContext<number | null>(null);

/**
 * The width of the sheet this is rendered in. Call it only below a
 * BottomSheet.
 *
 * @description
 * The sheet's laid-out width once it has been laid out; 0 before that, as
 * the web export has no window width to stand in that the lint rule on
 * window sizes would let this file read.
 *
 * @throws When called outside a `BottomSheet`, as on iOS and Android.
 */
export function useSheetWidth(): number {
  const width = useContext(SheetWidthContext);
  if (width === null) {
    throw new Error("useSheetWidth is called outside a BottomSheet");
  }
  return width;
}

type BottomSheetProps = {
  visible: boolean;
  /** A tap on the backdrop, Escape, or another screen taking the focus. */
  onClose: () => void;
  /** Heading in the sheet's top row. */
  title?: string;
  /**
   * - `content` — as tall as the content, up to 85% of the screen.
   * - `tall` — 85% of the screen, the body filling it.
   */
  size?: "content" | "tall";
  /** Pinned under the scrolling body (e.g. a primary button). */
  footer?: ReactNode;
  /**
   * The sheet's size each time it is laid out. Always placed along the
   * bottom edge here.
   */
  onFrame?: (frame: SheetFrame) => void;
  /** The body reaches the sheet's sides instead of sitting inside its margin. */
  edgeToEdge?: boolean;
  children: ReactNode;
};

export function BottomSheet({
  visible,
  onClose,
  title,
  size = "content",
  footer,
  onFrame,
  edgeToEdge = false,
  children,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [sheetWidth, setSheetWidth] = useState(0);

  // As on a device: a sheet does not outlive its screen's turn in front.
  const closeIfUp = useRef<() => void>(() => {});
  useEffect(() => {
    closeIfUp.current = () => {
      if (visible) onClose();
    };
  }, [visible, onClose]);
  useFocusEffect(useCallback(() => () => closeIfUp.current(), []));

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSheetWidth(width);
    onFrame?.({ width, height, placement: "bottom" });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={onClose}
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colors.sheetBackdrop },
          ]}
        />
        <View
          accessibilityViewIsModal
          onLayout={onLayout}
          style={[
            styles.sheet,
            { backgroundColor: colors.card },
            size === "content"
              ? { maxHeight: TALL_HEIGHT }
              : { height: TALL_HEIGHT },
          ]}
        >
          <SheetWidthContext.Provider value={sheetWidth}>
            {title ? (
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: colors.foreground }]}
              >
                {title}
              </Text>
            ) : null}
            <ScrollView
              style={size === "content" ? styles.bodyContent : styles.fill}
              contentContainerStyle={edgeToEdge ? undefined : styles.body}
            >
              {children}
            </ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </SheetWidthContext.Provider>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    borderTopLeftRadius: spacing.lg,
    borderTopRightRadius: spacing.lg,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
    paddingHorizontal: spacing.lg,
  },
  bodyContent: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.lg,
  },
  fill: {
    flex: 1,
  },
});
