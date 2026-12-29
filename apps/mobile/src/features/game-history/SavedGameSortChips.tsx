import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { FilterChips } from "../../components";
import { spacing } from "../../theme";
import { SAVED_GAME_SORTS, type SavedGameSort } from "./sort-saved-games";

type Props = {
  readonly value: SavedGameSort;
  readonly onChange: (sort: SavedGameSort) => void;
};

/**
 * The order of a list of saved games (`sortSavedGames`), drawn right above
 * the list: on the play tab's own side and on the full list. Chips, as the
 * published games on the tab's other side are ordered with, so that both
 * sides sort the same way; a second `SegmentedControl` under the one that
 * switches the sides would read as a switch of its own.
 */
export function SavedGameSortChips({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <View style={styles.chips}>
      <FilterChips
        // gameHistory.sort.{lastPlayed,created}
        options={SAVED_GAME_SORTS.map((sort) => ({
          value: sort,
          label: t(`gameHistory.sort.${sort}`),
        }))}
        selected={value}
        onSelect={(selected) => {
          const next = SAVED_GAME_SORTS.find((sort) => sort === selected);
          if (next) onChange(next);
        }}
        accessibilityLabel={t("gameHistory.sortLabel")}
        testID="saved-games-sort"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Cancels the screen's side padding: the chips scroll under its edges and
  // line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
});
