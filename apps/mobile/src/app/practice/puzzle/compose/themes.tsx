import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MobilePositionTheme } from "@blindfold-chess/features/mobile-api";
import { POSITION_DRAFT_MAX_TAG_IDS } from "@blindfold-chess/features/position-draft";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../../../components";
import { SearchField } from "../../../../components/SearchField";
import { GLOSSARY_CATEGORIES } from "../../../../features/glossary/types";
import {
  composeSession,
  useRequireComposeSession,
} from "../../../../features/puzzle-compose/use-compose-session";
import { usePositionTags } from "../../../../features/puzzle-compose/use-position-tags";
import {
  borderRadius,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../../../theme";

type Category = (typeof GLOSSARY_CATEGORIES)[number];

/** A category this build has no heading for is listed with the general terms. */
const categoryOf = ({ category }: MobilePositionTheme): Category =>
  GLOSSARY_CATEGORIES.find((known) => known === category) ?? "general";

const NO_CHUNK_IDS: readonly string[] = [];

/**
 * Puzzle Themes (パズルのテーマ): the themes a puzzle is tagged with, chosen
 * from all of them, grouped as in the glossary they come from.
 *
 * A tap takes effect at once and Back is the way to finish: the draft saves
 * itself, so a Save button here would suggest that leaving without it undoes
 * the choice. The search looks at the names on the device, since the list is
 * short enough to be there whole.
 */
export default function PuzzleThemesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const state = useRequireComposeSession();
  const { status, themes, reload } = usePositionTags(NO_CHUNK_IDS);
  const [query, setQuery] = useState("");

  if (state === null) return <Screen edges={["bottom"]}>{null}</Screen>;

  const selected = state.payload.themeIds;
  const full = selected.length >= POSITION_DRAFT_MAX_TAG_IDS;
  const toggle = (id: string) =>
    composeSession.update({
      themeIds: selected.includes(id)
        ? selected.filter((other) => other !== id)
        : [...selected, id],
    });

  const wanted = query.trim().toLowerCase();
  const matches = themes.filter((theme) =>
    theme.label.toLowerCase().includes(wanted),
  );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.head}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t("puzzleCompose.tags.searchThemes")}
            returnKeyType="default"
            style={[styles.search, { backgroundColor: colors.muted }]}
            testID="compose-themes-search"
          />
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {t("puzzleCompose.tags.selectedCount", {
              count: selected.length,
              max: POSITION_DRAFT_MAX_TAG_IDS,
            })}
          </Text>
        </View>
        {status === "loading" ? (
          <SkeletonListSection rows={8} subtitle />
        ) : status === "failed" ? (
          <ListSection>
            <ListRow
              title={t("problemList.loadFailed")}
              subtitle={t("problemList.tapToRetry")}
              accessory="none"
              onPress={reload}
              testID="compose-themes-failed"
            />
          </ListSection>
        ) : matches.length === 0 ? (
          <ListSection>
            <ListRow title={t("puzzleCompose.tags.noThemes")} />
          </ListSection>
        ) : (
          // glossary.categories.{tactics,strategy,endgame,opening,structure,general,principle}
          GLOSSARY_CATEGORIES.map((category) => {
            const inCategory = matches.filter(
              (theme) => categoryOf(theme) === category,
            );
            if (inCategory.length === 0) return null;
            return (
              <ListSection
                key={category}
                title={t(`glossary.categories.${category}`)}
              >
                {inCategory.map((theme) => {
                  const chosen = selected.includes(theme.id);
                  return (
                    <ThemeRow
                      key={theme.id}
                      theme={theme}
                      chosen={chosen}
                      disabled={full && !chosen}
                      onPress={() => toggle(theme.id)}
                    />
                  );
                })}
              </ListSection>
            );
          })
        )}
      </ScrollView>
    </Screen>
  );
}

function ThemeRow({
  theme,
  chosen,
  disabled,
  onPress,
}: {
  theme: MobilePositionTheme;
  chosen: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <ListRow
      title={theme.label}
      footnote={
        theme.definition ? (
          <Text
            numberOfLines={2}
            style={[styles.definition, { color: colors.mutedForeground }]}
          >
            {theme.definition}
          </Text>
        ) : undefined
      }
      accessory={chosen ? "check" : "none"}
      // Keeps the check mark's room, so that the texts do not wrap anew, and
      // the rows below do not move, as it comes and goes.
      trailing={chosen ? undefined : <View style={styles.checkRoom} />}
      accessibilityLabel={
        theme.definition ? `${theme.label}, ${theme.definition}` : theme.label
      }
      disabled={disabled}
      onPress={onPress}
      testID={`compose-theme-${theme.slug}`}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  head: {
    gap: spacing.sm,
  },
  search: {
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md,
  },
  count: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  // `ListRow`'s subtitle, held to two lines.
  definition: {
    fontSize: 13,
    lineHeight: 18,
  },
  checkRoom: {
    width: 20,
  },
});
