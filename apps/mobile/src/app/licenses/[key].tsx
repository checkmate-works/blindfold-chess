import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection, Screen } from "../../components";
import { findPackage, licenseTextOf } from "../../features/licenses/catalog";
import { openUrlInApp } from "../../lib/web-pages";
import { borderRadius, fontSize, spacing, useTheme } from "../../theme";

/**
 * One package's licence: its version, licence and repository, then the
 * licence file it ships, word for word. Named after the package in the
 * header.
 */
export default function LicenseDetailScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pkg = findPackage(key ?? "");
  const text = pkg ? licenseTextOf(pkg) : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: pkg?.name ?? "" }} />
      <ScrollView contentContainerStyle={styles.content}>
        {pkg ? (
          <>
            <ListSection>
              <ListRow title={t("licenses.version")} value={pkg.version} />
              <ListRow title={t("licenses.license")} value={pkg.license} />
              {pkg.url && (
                <ListRow
                  title={t("licenses.sourceCode")}
                  value={pkg.url.replace(/^https:\/\//, "")}
                  accessory="external"
                  onPress={() => openUrlInApp(pkg.url!, colors.linkPrimary)}
                />
              )}
            </ListSection>
            {text ? (
              <View
                style={[
                  styles.textPanel,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.panelBorder,
                  },
                ]}
              >
                <Text
                  selectable
                  style={[styles.licenseText, { color: colors.foreground }]}
                >
                  {text}
                </Text>
              </View>
            ) : (
              <Text style={[styles.note, { color: colors.mutedForeground }]}>
                {t("licenses.noLicenseFile")}
              </Text>
            )}
          </>
        ) : (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("licenses.notFound")}
          </Text>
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
  textPanel: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  licenseText: {
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
    fontSize: fontSize.xs,
    lineHeight: 17,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
