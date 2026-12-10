import { useCallback, useEffect, useRef, useState } from "react";
import {
  BackHandler,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SymbolView } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { BottomBar } from "../components/BottomBar";
import { Button } from "../components/Button";
import { PageDots } from "../components/PageDots";
import { Screen } from "../components/Screen";
import { DeviceFrame } from "../features/onboarding/DeviceFrame";
import { SlidePreview } from "../features/onboarding/SlidePreview";
import {
  onboardingSlides,
  type OnboardingExit,
  type OnboardingSlide,
} from "../features/onboarding/slides";
import { useContentWidth } from "../layout";
import { TAB_ICONS, type TabIcon } from "../navigation/tab-icons";
import { fontWeight, spacing, touchTarget, useTheme } from "../theme";

/**
 * The picture over each slide's heading: the tab the slide is about, drawn
 * as the tab bar draws it, from the same table (`TAB_ICONS`) so the two
 * cannot drift apart. The account slide is about the mypage tab, where the
 * account lives.
 */
const SLIDE_ICONS: Readonly<Record<OnboardingSlide, TabIcon>> = {
  practice: TAB_ICONS.practice,
  dojo: TAB_ICONS.dojo,
  play: TAB_ICONS.play,
  account: TAB_ICONS.mypage,
};

const ICON_SIZE = 26;

/** A slide's side padding. */
const SLIDE_PADDING = spacing.lg;

/** The sample's side margin, inside the slide's padding. */
const PREVIEW_MARGIN = spacing.lg;

interface OnboardingScreenProps {
  /**
   * Whether the viewer is signed out in a build that has accounts: they get
   * the account slide and the sign-in link.
   */
  guest: boolean;
  /** Leaves the introduction. Recording that it was seen, and where to go, are the route's. */
  onExit: (exit: OnboardingExit) => void | Promise<void>;
}

/**
 * The introduction: full-screen slides, one thing the app does per slide.
 *
 * @description
 * Practise, earn a belt in the dojo, play the engine blindfold, and, for a
 * guest, what an account adds (`onboardingSlides`). The layout is the
 * mahjong app's (PaiForge mahjong-scoring), so the two apps introduce
 * themselves the same way.
 *
 * A slide reads top to bottom: the tab's icon, a heading (two lines kept),
 * a line or two under it, then a sample of the screen in a phone's outline
 * (`DeviceFrame`, `SlidePreview`). The sample runs under the fixed footer,
 * which cuts it off, so the screen reads as carrying on.
 *
 * Outside the slides there are only:
 * - the text action at the top right: "Skip", which on the last slide
 *   becomes "Start without an account" for a guest (same place, same
 *   meaning: out without going further) and is gone otherwise;
 * - the footer's dots: which slide this is;
 * - the footer's filled button: "Next", which on the last slide becomes
 *   "Sign up free" for a guest and "Get started" otherwise;
 * - for a guest, the sign-in link under that button.
 *
 * Slides are swiped sideways; "Next" moves the same pager one slide on.
 * Android's back button moves one slide back.
 *
 * The sign-in link is for a player who already has an account from the
 * web: it is the same account, and without the link the only thing the
 * introduction offers them is registering again. It is on every slide
 * rather than the last one only, so they need not read to the end to find
 * it, and so the footer is the same height on every slide. A link on the
 * last slide alone made the dots and the button jump up there and the
 * sample shorter.
 *
 * An account is optional and a guest can use everything but what is
 * recorded, so the last slide always has a way out without one.
 *
 * Rejected:
 * - A button per slide that opens what the slide showed (the practice's
 *   setup, the dojo, the AI-game setup), which this screen had before. Two
 *   stacked buttons whose labels changed on every slide took the room the
 *   sample has now, and each destination needed its own way to carry the
 *   explanation on. Reading to the end now lands on home with its tour
 *   (`homeHrefFor`), which points at the first thing to do.
 * - Screenshots as samples; `SlidePreview` says why.
 *
 * @flow
 * 1. "Next" or a swipe moves on a slide
 * 2. "Skip" leaves with `skip`; "Start without an account" and "Get
 *    started" with `home`
 * 3. "Sign up free" leaves with `sign-up`, the sign-in link with `sign-in`
 */
export function OnboardingScreen({ guest, onExit }: OnboardingScreenProps) {
  // Fixed for one viewing: the slides do not come and go if the account
  // state changes while it is open.
  const [slides] = useState(() => onboardingSlides(guest));
  const [page, setPage] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const leaving = useRef(false);
  const pager = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();
  const columnWidth = useContentWidth();
  const { colors } = useTheme();
  const { t } = useTranslation();
  // One page of the pager: the content column `Screen` lays the slides out
  // in, less the side insets it pads. The pager pages by this width, so it
  // has to be the pager's own width, known before the first layout.
  const width = columnWidth - insets.left - insets.right;
  const isLast = page === slides.length - 1;
  const endsWithAccount = slides[slides.length - 1] === "account";

  async function exit(to: OnboardingExit) {
    if (leaving.current) return;
    leaving.current = true;
    setIsLeaving(true);
    try {
      await onExit(to);
    } finally {
      leaving.current = false;
      setIsLeaving(false);
    }
  }

  const goTo = useCallback(
    (next: number) => pager.current?.scrollTo({ x: next * width }),
    [width],
  );

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    setPage(Math.min(Math.max(next, 0), slides.length - 1));
  };

  // Android's back button: one slide back. On the first slide it is left to
  // the OS, which goes back to Help & About on a replay and leaves the app
  // on a first launch (the introduction is then shown again next time).
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (page === 0) return false;
        goTo(page - 1);
        return true;
      },
    );
    return () => subscription.remove();
  }, [page, goTo]);

  /** The sampled screen's header title: the tab's own. The game screen has none. */
  const previewTitles: Readonly<Record<OnboardingSlide, string | undefined>> = {
    practice: t("tabs.practice"),
    dojo: t("tabs.dojo"),
    play: undefined,
    account: t("mypage.title"),
  };

  return (
    // The bottom edge is left out: `BottomBar` pads the home indicator in
    // its own colour. The bar is the screen's footer, so on a tablet its
    // band runs across the window under the column of slides.
    <Screen
      edges={["top", "left", "right"]}
      footer={
        <BottomBar style={styles.footer}>
          <PageDots
            testID="onboarding-progress"
            count={slides.length}
            index={page}
            accessibilityLabel={t("onboarding.progress", {
              current: page + 1,
              total: slides.length,
            })}
          />
          <View style={styles.actions}>
            {isLast ? (
              <Button
                testID={
                  endsWithAccount ? "onboarding-sign-up" : "onboarding-start"
                }
                title={t(
                  endsWithAccount ? "onboarding.signUp" : "onboarding.start",
                )}
                size="lg"
                fullWidth
                disabled={isLeaving}
                onPress={() => void exit(endsWithAccount ? "sign-up" : "home")}
              />
            ) : (
              <Button
                testID="onboarding-next"
                title={t("onboarding.next")}
                size="lg"
                fullWidth
                disabled={isLeaving}
                onPress={() => goTo(page + 1)}
              />
            )}
            {guest && (
              <Button
                testID="onboarding-sign-in"
                title={t("onboarding.signIn")}
                variant="ghost"
                size="sm"
                disabled={isLeaving}
                onPress={() => void exit("sign-in")}
              />
            )}
          </View>
        </BottomBar>
      }
    >
      <View style={styles.top}>
        {!isLast && (
          <Button
            testID="onboarding-skip"
            title={t("onboarding.skip")}
            variant="ghost"
            size="sm"
            disabled={isLeaving}
            onPress={() => void exit("skip")}
          />
        )}
        {isLast && endsWithAccount && (
          <Button
            testID="onboarding-guest"
            title={t("onboarding.startAsGuest")}
            variant="ghost"
            size="sm"
            disabled={isLeaving}
            onPress={() => void exit("home")}
          />
        )}
      </View>

      <ScrollView
        ref={pager}
        testID="onboarding-pager"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        scrollEnabled={!isLeaving}
        onScroll={onScroll}
        style={styles.pager}
      >
        {slides.map((slide, index) => (
          <View
            key={slide}
            testID={`onboarding-slide-${slide}`}
            // Only the slide on screen is read out; the others are a swipe away.
            accessibilityElementsHidden={index !== page}
            importantForAccessibility={
              index === page ? "auto" : "no-hide-descendants"
            }
            style={[styles.slide, { width }]}
          >
            <View style={[styles.icon, { backgroundColor: colors.secondary }]}>
              <SymbolView
                name={SLIDE_ICONS[slide].sf.default}
                size={ICON_SIZE}
                tintColor={colors.primary}
                fallback={
                  <MaterialCommunityIcons
                    name={SLIDE_ICONS[slide].material}
                    size={ICON_SIZE}
                    color={colors.primary}
                  />
                }
              />
            </View>
            {/* onboarding.slides.practice.title, onboarding.slides.dojo.title, onboarding.slides.play.title, onboarding.slides.account.title */}
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.foreground }]}
            >
              {t(`onboarding.slides.${slide}.title`)}
            </Text>
            {/* Keeps a word or two from being left alone on the last line (iOS). */}
            <Text
              style={[styles.description, { color: colors.mutedForeground }]}
              lineBreakStrategyIOS="push-out"
            >
              {t(`onboarding.slides.${slide}.description`)}
            </Text>
            <View style={styles.preview}>
              <DeviceFrame
                title={previewTitles[slide]}
                width={width - 2 * (SLIDE_PADDING + PREVIEW_MARGIN)}
              >
                <SlidePreview slide={slide} />
              </DeviceFrame>
            </View>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: {
    // Kept on a slide with no text action too, so the slides do not move.
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  pager: { flex: 1 },
  slide: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: SLIDE_PADDING,
  },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: spacing.md,
    // Two lines always, so a heading that fits on one leaves the sample
    // where it is on the other slides and in the other languages.
    minHeight: 60,
    fontSize: 22,
    lineHeight: 30,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  description: {
    marginTop: spacing.sm,
    minHeight: 44,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  preview: {
    flex: 1,
    alignSelf: "stretch",
    marginTop: 20,
    marginHorizontal: PREVIEW_MARGIN,
  },
  footer: { gap: spacing.md },
  // Closer together than the dots are to the button: the link belongs to it.
  actions: { gap: spacing.xs },
});
