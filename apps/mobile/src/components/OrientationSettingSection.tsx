import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { BoardOrientation } from "@blindfold-chess/types";

import { spacing } from "../theme";
import { BoardOrientationSelector } from "./BoardOrientationSelector";
import { ListSection } from "./List";

type OrientationSettingSectionProps = {
  /** The i18n namespace holding `setup.orientation{,White,Black,Random}`. */
  namespace: "coordinateQuiz" | "quadrants";
  value: BoardOrientation;
  onChange: (orientation: BoardOrientation) => void;
};

/**
 * A setup screen's "Game Settings" panel when the board orientation is its
 * only setting (coordinate quiz, quadrants).
 */
export function OrientationSettingSection({
  namespace,
  value,
  onChange,
}: OrientationSettingSectionProps) {
  const { t } = useTranslation();

  return (
    <ListSection title={t("common.gameSettings")}>
      <View style={styles.body}>
        <BoardOrientationSelector
          label={t(`${namespace}.setup.orientation`)}
          value={value}
          onChange={onChange}
          formatOption={(orientation) =>
            // coordinateQuiz.setup.orientationWhite, coordinateQuiz.setup.orientationBlack, coordinateQuiz.setup.orientationRandom
            // quadrants.setup.orientationWhite, quadrants.setup.orientationBlack, quadrants.setup.orientationRandom (BOARD_ORIENTATIONS)
            t(`${namespace}.setup.orientation${capitalize(orientation)}`)
          }
        />
      </View>
    </ListSection>
  );
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

const styles = StyleSheet.create({
  body: {
    padding: spacing.md,
  },
});
