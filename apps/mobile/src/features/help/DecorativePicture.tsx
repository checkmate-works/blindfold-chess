import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

type Props = {
  children: ReactNode;
  /** How the page lays the picture out (centred, stacked, ...). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A picture on a help page that the page's text already says in words. It
 * takes no taps, so a board or a keypad drawn with the practice's real
 * components cannot be operated from the help sheet, and VoiceOver and
 * TalkBack skip it and everything inside it, so the explanation is not read
 * a second time as a run of squares and buttons.
 */
export function DecorativePicture({ children, style }: Props) {
  return (
    <View
      style={style}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}
