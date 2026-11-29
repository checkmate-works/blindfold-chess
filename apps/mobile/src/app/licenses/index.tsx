import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection, Screen } from "../../components";
import {
  findEnginePackage,
  libraryPackages,
} from "../../features/licenses/catalog";
import {
  packageKey,
  type LicensedPackage,
} from "../../features/licenses/types";
import { openUrlInApp } from "../../lib/web-pages";
import { borderRadius, fontSize, spacing, useTheme } from "../../theme";

function detailHref(pkg: LicensedPackage): Href {
  return `/licenses/${encodeURIComponent(packageKey(pkg))}` as Href;
}

/**
 * Open-source licenses: the chess engine first, with where its source is
 * and the GPL note, then every package the app ships with its licence, each
 * row opening the licence text.
 *
 * @description
 * Native rather than the web's `/licenses`, which lists what the web
 * bundles (its engines, its HEIC decoder) and not what this app ships. The
 * list comes from the app's own dependency graph (`pnpm bundle-licenses`).
 */
export default function LicensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const engine = findEnginePackage();
  const libraries = useMemo(() => libraryPackages(query), [query]);

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={[styles.intro, { color: colors.mutedForeground }]}>
          {t("licenses.introduction")}
        </Text>
        {engine && (
          <ListSection
            title={t("licenses.engineTitle")}
            footer={t("licenses.gplNote")}
          >
            <ListRow
              title={t("licenses.stockfishName")}
              subtitle={t("licenses.stockfishDescription")}
            />
            {engine.url && (
              <ListRow
                title={t("licenses.sourceCode")}
                value={engine.url.replace(/^https:\/\//, "")}
                accessory="external"
                onPress={() => openUrlInApp(engine.url!, colors.primary)}
                testID="licenses-engine-source"
              />
            )}
            <ListRow
              title={t("licenses.licenseText")}
              value={engine.license}
              onPress={() => router.push(detailHref(engine))}
              testID="licenses-engine-license"
            />
          </ListSection>
        )}
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("licenses.search")}
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={[
            styles.search,
            { color: colors.foreground, backgroundColor: colors.muted },
          ]}
        />
        {libraries.length > 0 && (
          <ListSection
            title={t("licenses.librariesTitle", { total: libraries.length })}
          >
            {libraries.map((pkg) => (
              <ListRow
                key={packageKey(pkg)}
                title={pkg.name}
                subtitle={pkg.version}
                value={pkg.license}
                onPress={() => router.push(detailHref(pkg))}
              />
            ))}
          </ListSection>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  intro: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  search: {
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md,
  },
});
