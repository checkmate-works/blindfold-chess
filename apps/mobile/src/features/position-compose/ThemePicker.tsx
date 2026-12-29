import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  GLOSSARY_CATEGORIES,
  type GlossaryCategory,
} from "@blindfold-chess/features/glossary";
import type { MobilePositionTheme } from "@blindfold-chess/features/mobile-api";
import { POSITION_DRAFT_MAX_TAG_IDS } from "@blindfold-chess/features/position-draft";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../components";
import { SearchField } from "../../components/SearchField";
import { usePositionTags } from "./use-position-tags";
import {
  borderRadius,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/** A category this build has no heading for is listed with the general terms. */
const categoryOf = ({ category }: MobilePositionTheme): GlossaryCategory =>
  GLOSSARY_CATEGORIES.find((known) => known === category) ?? "general";

const NO_CHUNK_IDS: readonly string[] = [];

const NO_IDS: readonly string[] = [];

/**
 * The themes to tag a problem with, chosen from all of them, grouped as in
 * the glossary they come from. The body of a screen; who holds the choice is
 * the caller's: the problem being written (`ComposeThemesScreen`) or a
 * suggestion for another member's problem.
 *
 * A tap takes effect at once and Back is the way to finish: nothing here is
 * lost by leaving, so a Save button would suggest that leaving without it
 * undoes the choice. The search looks at the names on the device, since the
 * list is short enough to be there whole.
 *
 * `excludedIds` are left out of the list: the themes a problem already has,
 * when what is chosen is what to add to it.
 */
export function ThemePicker({
  selected,
  onChange,
  excludedIds = NO_IDS,
}: {
  selected: readonly string[];
  onChange: (themeIds: readonly string[]) => void;
  excludedIds?: readonly string[];
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { status, themes, reload } = usePositionTags(NO_CHUNK_IDS);
  const [query, setQuery] = useState("");

  const full = selected.length >= POSITION_DRAFT_MAX_TAG_IDS;
  const toggle = (id: string) =>
    onChange(
      selected.includes(id)
        ? selected.filter((other) => other !== id)
        : [...selected, id],
    );

  const wanted = query.trim().toLowerCase();
  const matches = themes.filter(
    (theme) =>
      !excludedIds.includes(theme.id) &&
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
            placeholder={t("positionCompose.tags.searchThemes")}
            returnKeyType="default"
            style={[styles.search, { backgroundColor: colors.muted }]}
            testID="compose-themes-search"
          />
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {t("positionCompose.tags.selectedCount", {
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
            <ListRow title={t("positionCompose.tags.noThemes")} />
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
