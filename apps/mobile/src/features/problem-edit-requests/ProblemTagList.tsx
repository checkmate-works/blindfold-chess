import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type {
  MobileChunkSummary,
  MobilePositionTheme,
} from "@blindfold-chess/features/mobile-api";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/**
 * The themes and chunks of a problem, or those a suggestion would add: each
 * kind under its own label, a kind with none left out.
 *
 * The themes are the operator's terms, drawn as one line of text. A chunk's
 * title is text another member wrote (sent under the chunk list's rules), so
 * each is a line of its own that opens the chunk's page: that page has the
 * Report and Block for it, one tap away, as on the screen that chooses
 * chunks. The title is drawn plain, as written.
 *
 * `hiddenCount` is how many more tags there are that the server did not send
 * (a chunk not yet checked, or by a member the viewer does not see). The
 * line says so, because accepting a suggestion adds those too.
 */
export function ProblemTagList({
  themes,
  chunks,
  hiddenCount = 0,
  testID,
}: {
  themes: readonly MobilePositionTheme[];
  chunks: readonly MobileChunkSummary[];
  hiddenCount?: number;
  testID: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const label = [styles.label, { color: colors.mutedForeground }];
  return (
    <View style={styles.list}>
      {themes.length > 0 ? (
        <View style={styles.part}>
          <Text style={label}>{t("positionCompose.tags.themes")}</Text>
          <Text
            style={[styles.themes, { color: colors.foreground }]}
            testID={`${testID}-themes`}
          >
            {themes
              .map((theme) => theme.label)
              .join(t("problemEditRequests.tagSeparator"))}
          </Text>
        </View>
      ) : null}
      {chunks.length > 0 ? (
        <View style={styles.part}>
          <Text style={label}>{t("positionCompose.tags.chunks")}</Text>
          {chunks.map((chunk) => (
            <Pressable
              key={chunk.id}
              onPress={() =>
                router.push({
                  pathname: "/chunks/[slug]",
                  params: { slug: chunk.slug, title: chunk.title },
                })
              }
              accessibilityRole="link"
              style={({ pressed }) => [
                styles.chunk,
                pressed && { backgroundColor: colors.muted },
              ]}
              testID={`${testID}-chunk-${chunk.slug}`}
            >
              <Text style={[styles.chunkTitle, { color: colors.linkPrimary }]}>
                {chunk.title}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {hiddenCount > 0 ? (
        <Text
          style={[styles.hidden, { color: colors.mutedForeground }]}
          testID={`${testID}-hidden`}
        >
          {t("problemEditRequests.hiddenTags", { count: hiddenCount })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  part: {
    gap: 2,
  },
  label: {
    fontSize: fontSize.sm,
    lineHeight: 18,
    fontWeight: fontWeight.medium,
  },
  themes: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  chunk: {
    minHeight: touchTarget.actionSize,
    justifyContent: "center",
    borderRadius: borderRadius.md,
  },
  chunkTitle: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  hidden: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
