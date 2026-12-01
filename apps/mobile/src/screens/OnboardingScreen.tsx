import { useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import FontAwesome5 from "@expo/vector-icons/FontAwesome5";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../components/Button";
import { PageDots } from "../components/PageDots";
import { BeltBadge } from "../features/dojo/BeltBadge";
import { MENTOR } from "../features/onboarding/constants/mentor";
import type { OnboardingDestination } from "../features/onboarding/destinations";
import { HowToPlayDemo as RoutePlannerDemo } from "../features/route-planner/components/HowToPlayDemo";
import { HowToPlayDemo as SquareColorsDemo } from "../features/square-colors/components/HowToPlayDemo";
import { controlSize, useTheme } from "../theme";

const slides = ["intro", "exercise", "ranks", "ai"] as const;
type Slide = (typeof slides)[number];
const practices = ["square-colors", "route-planner"] as const;
const practiceKeys = {
  "square-colors": "squareColors",
  "route-planner": "routePlanner",
} as const;

interface OnboardingScreenProps {
  onComplete: (
    destination: OnboardingDestination | null,
  ) => void | Promise<void>;
}

/**
 * The introduction: four slides, each ending in a way into the app.
 *
 * @description
 * A fixed heading and footer frame an independently scrollable slide body.
 *
 * Every slide's filled button acts on what the slide just showed: the
 * first goes on to the explanation, the practice slide opens the practice
 * picked on it, the rank slide opens the dojo, the last starts an AI game.
 * The outlined button is the way past: on to the next slide, named for what
 * it is about rather than "Next", or, on the first and last slides, out to
 * home. A plain "Next" as the filled button made reading on the main action
 * of every slide and left the slide's own subject to the lesser button.
 *
 * Wherever a button leaves, the screen it opens carries on the explanation
 * with its own tour (`onboarding-routes.ts`), so leaving early does not end
 * the introduction on an unexplained screen.
 *
 * The first slide used to be two: a welcome screen and an overview slide
 * that said the same thing again in other words. They are one slide now,
 * the welcome's heading over one sentence.
 */
export function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const [page, setPage] = useState(0);
  const [practice, setPractice] =
    useState<(typeof practices)[number]>("square-colors");
  const [buttonLabelHeight, setButtonLabelHeight] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const leaving = useRef(false);
  const insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const { colors } = useTheme();
  const { t, i18n } = useTranslation();
  const slide = slides[page];
  const isLast = page === slides.length - 1;
  const practiceKey = practiceKeys[practice];
  // The footer size every other screen's pinned buttons use; it grows only
  // when the longest label on any slide wraps, so the buttons never change
  // height between slides.
  const buttonStyle = {
    minHeight: Math.max(
      controlSize.lg.minHeight,
      buttonLabelHeight + 2 * controlSize.lg.paddingVertical + 2,
    ),
  };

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
        {page > 0 ? (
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
        {/* The last slide's own button finishes, so Skip would be a second way out. */}
        {!isLast && (
          <Button
            title={t("onboarding.skip")}
            variant="ghost"
            size="sm"
            disabled={isLeaving}
            onPress={() => void finish(null)}
          />
        )}
      </View>
      <StableHeading
        key={`${width}:${fontScale}:${i18n.language}`}
        title={t(titleKey(slide))}
        titles={slides.map((s) => t(titleKey(s)))}
      />
      <ScrollView
        key={page}
        testID="onboarding-body"
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <View style={styles.panel}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.visualSlot}
          >
            {slide === "exercise" ? (
              // The setup screen's own demo, so the slide shows what the
              // practice looks like while it is played, not an emblem of it.
              practice === "square-colors" ? (
                <SquareColorsDemo />
              ) : (
                <RoutePlannerDemo />
              )
            ) : slide === "intro" ? (
              <Image
                source={MENTOR.avatar}
                style={[
                  styles.visual,
                  {
                    backgroundColor: colors.muted,
                    borderColor: colors.panelBorder,
                  },
                ]}
              />
            ) : slide === "ranks" ? (
              <BeltBadge slug="1dan" size={120} />
            ) : (
              <View
                style={[
                  styles.visual,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.panelBorder,
                  },
                ]}
              >
                <FontAwesome5 name="robot" size={56} color={colors.primary} />
              </View>
            )}
          </View>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {t(bodyKey(slide))}
          </Text>
          {slide === "exercise" && (
            <View style={styles.practiceSection}>
              <View style={styles.choices}>
                {practices.map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    aria-checked={practice === value}
                    accessibilityState={{
                      checked: practice === value,
                      disabled: isLeaving,
                    }}
                    disabled={isLeaving}
                    onPress={() => setPractice(value)}
                    style={[
                      styles.choice,
                      {
                        borderColor:
                          practice === value
                            ? colors.primary
                            : colors.panelBorder,
                        backgroundColor:
                          practice === value ? colors.secondary : colors.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color:
                            practice === value
                              ? colors.primary
                              : colors.foreground,
                        },
                      ]}
                    >
                      {t(`practice.${practiceKeys[value]}.title`)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.detail, { color: colors.mutedForeground }]}
              >
                {t(`onboarding.intro.${practiceKey}Body`)}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: colors.panelBorder }]}>
        <View style={styles.panel}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            pointerEvents="none"
            style={styles.measure}
          >
            {[
              "intro.explain",
              "intro.start",
              "intro.startPractice",
              "intro.toRanks",
              "intro.openDojo",
              "intro.toAi",
              "intro.playAi",
              "intro.finish",
            ].map((key) => (
              <Text
                key={key}
                style={[styles.measure, styles.buttonMeasure]}
                onLayout={(event) => {
                  const measured = event.nativeEvent.layout.height;
                  setButtonLabelHeight((current) =>
                    Math.max(current, measured),
                  );
                }}
              >
                {t(`onboarding.${key}`)}
              </Text>
            ))}
          </View>
          <PageDots
            testID="onboarding-progress"
            count={slides.length}
            index={page}
            accessibilityLabel={t("onboarding.intro.progress", {
              current: page + 1,
              total: slides.length,
            })}
          />
          <Button
            testID="onboarding-primary"
            title={t(primaryLabelKey(slide))}
            size="lg"
            fullWidth
            style={buttonStyle}
            disabled={isLeaving}
            onPress={() => {
              switch (slide) {
                case "intro":
                  return setPage(page + 1);
                case "exercise":
                  return void finish({ kind: "practice-setup", practice });
                case "ranks":
                  return void finish({ kind: "dojo" });
                case "ai":
                  return void finish({ kind: "ai-game" });
              }
            }}
          />
          <Button
            testID="onboarding-secondary"
            title={t(secondaryLabelKey(slide))}
            size="lg"
            fullWidth
            variant="outline"
            style={buttonStyle}
            disabled={isLeaving}
            onPress={() =>
              slide === "exercise" || slide === "ranks"
                ? setPage(page + 1)
                : void finish({ kind: "home" })
            }
          />
        </View>
      </View>
    </View>
  );
}

/** The first slide keeps the welcome's heading and text keys. */
function titleKey(slide: Slide) {
  return slide === "intro"
    ? "onboarding.intro.title"
    : `onboarding.intro.${slide}Title`;
}

function bodyKey(slide: Slide) {
  return slide === "intro"
    ? "onboarding.intro.body"
    : `onboarding.intro.${slide}Body`;
}

/** The filled button's label: what the slide is about, opened. */
function primaryLabelKey(slide: Slide) {
  switch (slide) {
    case "intro":
      return "onboarding.intro.explain";
    case "exercise":
      return "onboarding.intro.startPractice";
    case "ranks":
      return "onboarding.intro.openDojo";
    case "ai":
      return "onboarding.intro.playAi";
  }
}

/**
 * The outlined button's label. In the middle it names the slide it goes on
 * to ("Next: the Dojo"); at either end it leaves for home.
 */
function secondaryLabelKey(slide: Slide) {
  switch (slide) {
    case "intro":
      return "onboarding.intro.start";
    case "exercise":
      return "onboarding.intro.toRanks";
    case "ranks":
      return "onboarding.intro.toAi";
    case "ai":
      return "onboarding.intro.finish";
  }
}

/** Measure every localized heading up front, so wrapping never moves the body on Next. */
function StableHeading({ title, titles }: { title: string; titles: string[] }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [height, setHeight] = useState(96 * fontScale);
  return (
    <View style={styles.headingArea}>
      <View style={[styles.headingSlot, { height }]}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
          style={styles.measure}
          pointerEvents="none"
        >
          {titles.map((text) => (
            <Text
              key={text}
              style={[styles.title, styles.measure]}
              onLayout={(event) => {
                const measured = event.nativeEvent.layout.height;
                setHeight((current) => Math.max(current, measured));
              }}
            >
              {text}
            </Text>
          ))}
        </View>
        <Text
          testID="onboarding-title"
          accessibilityRole="header"
          style={[styles.title, { color: colors.foreground }]}
        >
          {title}
        </Text>
      </View>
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
  headingArea: { paddingHorizontal: 24, paddingTop: 16, flexShrink: 0 },
  headingSlot: { width: "100%", maxWidth: 480, alignSelf: "center" },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "700",
    textAlign: "center",
  },
  measure: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 24, paddingBottom: 24 },
  panel: { width: "100%", maxWidth: 480, alignSelf: "center", gap: 12 },
  visualSlot: {
    minHeight: 152,
    alignItems: "center",
    justifyContent: "center",
  },
  visual: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { fontSize: 17, lineHeight: 27 },
  detail: { fontSize: 15, lineHeight: 24 },
  practiceSection: { gap: 12, marginTop: 8 },
  choices: { flexDirection: "row", gap: 8 },
  choice: {
    flex: 1,
    minHeight: 48,
    borderWidth: 2,
    borderRadius: 14,
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  choiceText: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  footer: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexShrink: 0,
  },
  buttonMeasure: {
    left: 25,
    right: 25,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    textAlign: "center",
  },
});
