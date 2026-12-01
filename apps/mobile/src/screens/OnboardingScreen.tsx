import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../components/Button";
import { StaticBoard } from "../components/StaticBoard";
import type { OnboardingDestination } from "../features/onboarding/destinations";
import { useTheme } from "../theme";

const slides = ["overview", "features", "exercise"] as const;

interface OnboardingScreenProps {
  onComplete: (
    destination: OnboardingDestination | null,
  ) => void | Promise<void>;
}

/** One full-screen introduction, with no nested modals or simulated chat. */
export function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const [page, setPage] = useState(-1);
  const [isLeaving, setIsLeaving] = useState(false);
  const leaving = useRef(false);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const slide = page >= 0 ? slides[page] : undefined;
  const isLast = page === slides.length - 1;

  async function finish(destination: OnboardingDestination | null) {
    if (leaving.current) return;
    leaving.current = true;
    setIsLeaving(true);
    try {
      await onComplete(destination);
    } finally {
      leaving.current = false;
      setIsLeaving(false);
    }
  }

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: colors.page,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.header}>
        {slide ? (
          <Button
            title={t("onboarding.back")}
            variant="ghost"
            size="sm"
            disabled={isLeaving}
            onPress={() => setPage(page - 1)}
          />
        ) : (
          <View />
        )}
        <Button
          title={t("onboarding.skip")}
          variant="ghost"
          size="sm"
          disabled={isLeaving}
          onPress={() => void finish(null)}
        />
      </View>
      <ScrollView key={page} contentContainerStyle={styles.content}>
        <View style={styles.panel}>
          {slide && (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.progress, { color: colors.mutedForeground }]}
            >
              {t("onboarding.intro.progress", {
                current: page + 1,
                total: slides.length,
              })}
            </Text>
          )}
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.foreground }]}
          >
            {t(`onboarding.intro.${slide ? `${slide}Title` : "title"}`)}
          </Text>
          <View
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.visual,
              { backgroundColor: colors.card, borderColor: colors.panelBorder },
            ]}
          >
            <StaticBoard
              maxSize={224}
              horizontalInset={96}
              squareTint={(square) =>
                isLast && square === "e4" ? colors.primary : undefined
              }
              renderSquare={(square) =>
                isLast && square === "e4" ? (
                  <Text
                    style={[
                      styles.squareLabel,
                      { color: colors.primaryForeground },
                    ]}
                  >
                    e4
                  </Text>
                ) : null
              }
            />
          </View>
          {slide === "features" && (
            <View style={styles.tabList}>
              {(["practice", "play", "learn"] as const).map((tab) => (
                <View
                  key={tab}
                  style={[styles.tab, { backgroundColor: colors.muted }]}
                >
                  <Text style={{ color: colors.foreground }}>
                    {t(`tabs.${tab}`)}
                  </Text>
                </View>
              ))}
            </View>
          )}
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {t(`onboarding.intro.${slide ? `${slide}Body` : "body"}`)}
          </Text>
          <View style={styles.actions}>
            {!slide ? (
              <>
                <Button
                  title={t("onboarding.intro.explain")}
                  size="lg"
                  fullWidth
                  disabled={isLeaving}
                  onPress={() => setPage(0)}
                />
                <Button
                  title={t("onboarding.intro.start")}
                  size="lg"
                  fullWidth
                  variant="outline"
                  disabled={isLeaving}
                  onPress={() => void finish({ kind: "practice-list" })}
                />
              </>
            ) : isLast ? (
              <>
                <Button
                  title={t("onboarding.intro.tryPractice")}
                  size="lg"
                  fullWidth
                  disabled={isLeaving}
                  onPress={() =>
                    void finish({
                      kind: "training",
                      practice: "coordinate-quiz",
                    })
                  }
                />
                <Button
                  title={t("onboarding.browsePractices")}
                  fullWidth
                  variant="outline"
                  disabled={isLeaving}
                  onPress={() => void finish({ kind: "practice-list" })}
                />
              </>
            ) : (
              <Button
                title={t("onboarding.intro.next")}
                size="lg"
                fullWidth
                disabled={isLeaving}
                onPress={() => setPage(page + 1)}
              />
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  panel: { width: "100%", maxWidth: 480, alignSelf: "center", gap: 24 },
  progress: { fontSize: 14, textAlign: "center" },
  title: { fontSize: 28, fontWeight: "700", textAlign: "center" },
  visual: {
    alignItems: "center",
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
  },
  squareLabel: { fontSize: 16, fontWeight: "600" },
  body: { fontSize: 17, lineHeight: 27 },
  tabList: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
  },
  tab: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  actions: { gap: 12 },
});
