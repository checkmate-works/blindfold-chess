import Ionicons from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme, touchTarget, borderRadius } from "../theme";
import { HeaderTapGuard } from "./HeaderTapGuard";

type Props = {
  onPress: () => void;
  testID: string;
};

/**
 * The ink × shared by every way out of a modal (`ModalCloseButton`,
 * `SessionCloseButton`). The glyph is 26pt, larger than
 * `HeaderIconButton`'s 24pt, so that one is not reused; the hit area is the
 * platform's minimum.
 */
export function CloseIconButton({ onPress, testID }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <HeaderTapGuard>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t("common.close")}
        testID={testID}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? colors.muted : "transparent" },
        ]}
      >
        <Ionicons name="close" size={26} color={colors.foreground} />
      </Pressable>
    </HeaderTapGuard>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.button,
    alignItems: "center",
    justifyContent: "center",
  },
});
