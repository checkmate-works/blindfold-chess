import { useMemo, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  CHESS_OPENINGS,
  type ChessOpeningSeed,
  openingDisplayName,
} from "@blindfold-chess/features/openings";

import { ListRow, ListSection, Screen } from "../../../components";
import { SearchField } from "../../../components/SearchField";
import {
  openingSetupParams,
  searchOpenings,
} from "../../../features/ai-game/lib/opening-start";
import { borderRadius, fontSize, spacing, useTheme } from "../../../theme";

/**
 * Game from an opening (オープニングから対局): the opening families the web
 * offers at `/games/new/opening`, each with its name in the app's language,
 * its ECO code and its moves, and a search over them. Picking one opens the
 * setup screen (`/play/ai-game`) with the opening's line already played
 * (`moves`) and the player's colour preset (`color`), where strength and
 * the blindfold level are chosen as for any game.
 *
 * @description
 * The web hands the chosen opening to its PGN form, which shows the line in
 * the PGN box and asks for the settings there. The app skips that box and
 * goes straight to the setup screen: the game is the same, with one screen
 * fewer.
 *
 * The colour preset is the web's rule (`openingSetupParams`): the side that
 * played the line's last move, since an opening is chosen to be played as
 * that side, and the engine answers with the next move. The setup screen
 * lets the player change it, for this game only.
 *
 * The search matches the name shown, the English name, the ECO code and the
 * slug, so an opening is found by whichever name the player knows. The
 * list's 104 rows are drawn in one grouped panel in a scroll view rather
 * than a `FlatList`, as the glossary's list is: a virtualised list cannot
 * keep its rows inside one `ListSection`, and the rows are few and
 * plain enough to draw at once.
 *
 * The openings ship with the app, so the screen needs no account and no
 * network: a signed-out player uses it as is.
 */
export default function OpeningStartScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const locale = i18n.language;

  const openings = useMemo(
    () =>
      searchOpenings(CHESS_OPENINGS, query, (opening) =>
        openingDisplayName(opening.slug, locale),
      ),
    [query, locale],
  );

  const choose = (opening: ChessOpeningSeed) => {
    const params = openingSetupParams(opening);
    // Every opening shipped plays (a test plays each); one that did not
    // would have no start to give, so the row does nothing rather than open
    // the standard game in its place.
    if (!params) return;
    router.push({ pathname: "/play/ai-game", params });
  };

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t("aiGame.starts.opening.search")}
          returnKeyType="default"
          style={[styles.search, { backgroundColor: colors.muted }]}
          testID="opening-search"
        />
        <ListSection>
          {openings.length > 0 ? (
            openings.map((opening) => (
              <ListRow
                key={opening.slug}
                title={openingDisplayName(opening.slug, locale)}
                subtitle={`${opening.ecoCode} · ${opening.pgn}`}
                onPress={() => choose(opening)}
                testID={`opening-${opening.slug}`}
              />
            ))
          ) : (
            <ListRow title={t("aiGame.starts.opening.noResults")} />
          )}
        </ListSection>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  search: {
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md,
  },
});
