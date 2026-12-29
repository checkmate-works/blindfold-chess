import { Screen } from "./Screen";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import type { ReactNode } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import {
  useFocusEffect,
  useLocalSearchParams,
  useNavigation,
  usePathname,
} from "expo-router";
import type { ParamListBase } from "expo-router/react-navigation";
import type { NativeStackNavigationProp } from "expo-router/native-stack";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "./BottomSheet";
import { BottomBar, BottomBarCaption } from "./BottomBar";
import { Button } from "./Button";
import { ModeButtonRow } from "./ModeButtonRow";
import {
  helpPagesFor,
  moduleHelpSheetPages,
  type HelpVisuals,
} from "../features/help/help-pages";
import { PagedSheet } from "../features/help/PagedSheet";
import { useKeyboardBottomPadding } from "../hooks/useKeyboardCover";
import { HeaderIconButton } from "../navigation/HeaderIconButton";
import { ScreenNoticeSnackbar } from "../navigation/ScreenNoticeSnackbar";
import { SETUP_HELP_PARAM } from "../navigation/setup-help";
import {
  MOBILE_PRACTICE_MODULES,
  practiceModuleRoute,
} from "../navigation/practice-modules";
import { useTheme, spacing, fontSize, fontWeight } from "../theme";

/** A header button of a setup screen's own, beside the help. */
export type HeaderAction = {
  readonly icon: IoniconsIconName;
  readonly accessibilityLabel: string;
  readonly onPress: () => void;
  readonly testID?: string;
  /** Drawn as done or in effect (`HeaderIconButton`'s `active`). */
  readonly active?: boolean;
};

type PracticeSetupScreenProps = {
  /** From the feature's settings hook; false renders the loading gate. */
  isLoaded: boolean;
  /**
   * The single start button's label. Practice modules leave it out and get
   * the shared "Start", so every module reads the same; only a screen that
   * starts something other than a practice run (the AI game) names it.
   * Ignored when `onStartTraining` is given: the two mode buttons are
   * labelled "Challenge" / "Training".
   */
  startLabel?: string;
  /** Navigates to the feature's (timed) session screen with its own params. */
  onStart: () => void;
  /** Disables the start buttons while the form holds input that cannot start. */
  startDisabled?: boolean;
  /**
   * Opens the module's untimed training screen. When given, the footer shows
   * the two modes side by side instead of the single start button; modules
   * without a training mode omit it.
   */
  onStartTraining?: () => void;
  /**
   * The help a setup screen that is not a practice module (the AI game)
   * opens from the header's "?": one page, a title over a paragraph.
   * Practice modules leave it out; their help is found from the route.
   */
  helpPage?: { title: string; body: string };
  /**
   * One more header button, drawn before the "?" (the AI game's rank goal).
   * The help stays last, so the button comes and goes without moving it.
   */
  headerAction?: HeaderAction;
  /** Pictures for the help sheet's pages (`HelpVisuals`). */
  helpVisuals?: HelpVisuals;
  /** The feature's settings form. */
  children: ReactNode;
};

/**
 * The practice module whose setup screen is at `pathname`
 * (`/practice/<route>`), or undefined off the practice routes.
 */
function moduleForPath(pathname: string) {
  const route = pathname.split("/")[2];
  return MOBILE_PRACTICE_MODULES.find((m) => practiceModuleRoute(m) === route);
}

/**
 * How long a start tap holds the start buttons locked when the screen keeps
 * its focus. Long enough to outlast expo-router's queued push (it is
 * dispatched on the next render, well under a frame or two), short enough
 * that a retry after a validation error does not feel ignored.
 */
const START_RELEASE_MS = 1000;

/**
 * Wraps the start handlers so that, while the setup screen has focus, only
 * the first tap goes through.
 *
 * @description
 * `router.push` does not navigate synchronously: expo-router queues the
 * action and dispatches it on the next render, and the session modal then
 * animates in. A second tap in that window would push a second session on
 * top of the first. The lock is released when the screen regains focus
 * (the user came back from the session), so the next start works.
 *
 * Some handlers validate first and return without navigating (recall's
 * PGN check shows an error instead). The screen then never blurs, so the
 * focus release would never come; a timer releases the lock as long as the
 * screen still has focus, which a real push would have taken away by then.
 */
function useStartOnce() {
  const navigation = useNavigation();
  const lockedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      lockedRef.current = false;
      clearTimer();
    }, [clearTimer]),
  );

  useEffect(() => clearTimer, [clearTimer]);

  return useCallback(
    (handler: () => void) => () => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (navigation.isFocused()) lockedRef.current = false;
      }, START_RELEASE_MS);
      handler();
    },
    [navigation, clearTimer],
  );
}

/**
 * Shared layout for every practice setup screen: a loading gate while the
 * persisted settings hydrate, the scrollable settings form, and the start
 * buttons pinned to a bordered footer, so a run can start however far the
 * form is scrolled.
 *
 * The form keeps one order on every setup, each part a grouped panel
 * rather than the web's underlined heading: how to play (`HowToPlaySection`,
 * the module's description over a demo that plays the answer on a loop),
 * the module's settings, its articles (`PracticeArticlesSection`), then the
 * sign-in row (`ChallengeRulesNote`; a challenge that is never recorded
 * says so in its place). A free-play module has no sign-in row and, unless
 * its description alone would not show what a question looks like
 * (algebraic notation), no demo. The form is meant to fit on one screen
 * above the footer, which is why a setting that picks the subject also
 * narrows the articles to that subject's.
 *
 * The start buttons stay above the keyboard. A setup with a text box
 * (recall's PGN, which takes several lines, so Return adds a line and
 * nothing on the keyboard closes it) otherwise left a player who had just
 * pasted a game with Start out of sight. The screen is padded by
 * `useKeyboardBottomPadding` while the keyboard is up; dragging the form
 * closes the keyboard, and a tap on a row or switch while it is up acts at
 * once instead of only closing it.
 *
 * A module with a training mode shows its two modes as one
 * `ModeButtonRow` under a one-line hint with the challenge rules: Training
 * on the left (outlined), Challenge on the right (filled — the primary
 * action). Every such module uses the same two labels, named after the
 * modes the practice tab and the help sheet use, rather than per-module
 * wording ("Start Quiz", "Start Practice", "Start"). Training's own
 * explanation (untimed, ends on the ×) lives in the help sheet, not in a
 * second footer line.
 *
 * Rejected: the challenge button full width with the training button and
 * its description stacked under it. The footer grew three rows tall, and
 * the stack read as one action plus an afterthought rather than two modes.
 *
 * A module without a training mode has one full-width "Start" button, at
 * the same height as the row's.
 *
 * The header's trailing "?" opens the help sheet (`PagedSheet`) on the
 * module's own pages (the tutorial's explanations, and how to play where
 * the screen does not show it). There is no walk through the setup screen
 * itself (what it holds, then training, then the challenge): every
 * challenge setup once started its sheet with one, and after the first
 * setup screen it only stood between the "?" and the module's pages,
 * saying nothing the screen does not. The module is found from the route,
 * so a setup screen needs nothing extra for it. A free-play module whose help
 * would only repeat the screen — its description shown on it and no
 * tutorial — gets no "?" at all. A screen that is not a practice module
 * passes its one page as `helpPage`.
 */
export function PracticeSetupScreen({
  isLoaded,
  startLabel,
  onStart,
  startDisabled = false,
  onStartTraining,
  helpPage,
  headerAction,
  helpVisuals,
  children,
}: PracticeSetupScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const keyboardPadding = useKeyboardBottomPadding();
  const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
  const module = moduleForPath(usePathname());
  const { help } = useLocalSearchParams<{ help?: string }>();
  const modulePages = module
    ? moduleHelpSheetPages(
        t,
        module.i18nKey,
        helpPagesFor(module.i18nKey, module.howToPlayOnSetup ?? false),
        helpVisuals,
      )
    : [];
  const hasHelp = modulePages.length > 0 || helpPage !== undefined;
  // The page the sheet opens on, and undefined while it is closed.
  const [helpIndex, setHelpIndex] = useState<number>();
  const helpOpen = helpIndex !== undefined;
  const closeHelp = () => setHelpIndex(undefined);
  const startOnce = useStartOnce();

  // `?help=1` (`SETUP_HELP_PARAM`) opens the help sheet once the push that
  // brought the screen in has finished: a link that means the module's
  // tutorial (a guide's link card). A sheet presented mid-push would have to attach to a screen still
  // sliding in, so it waits for the transition. Once only: coming back to
  // the screen later leaves the sheet closed.
  const helpPending = useRef<number | undefined>(
    help === SETUP_HELP_PARAM.help && modulePages.length > 0 ? 0 : undefined,
  );
  useEffect(
    () =>
      navigation.addListener("transitionEnd", (event) => {
        if (event.data.closing || helpPending.current === undefined) return;
        setHelpIndex(helpPending.current);
        helpPending.current = undefined;
      }),
    [navigation],
  );

  // The header is set from primitives only, so a screen passing a new
  // `headerAction` object on every render does not set it again each time;
  // the press goes through a ref to the latest handler.
  const actionPress = useRef(headerAction?.onPress);
  actionPress.current = headerAction?.onPress;
  const actionIcon = headerAction?.icon;
  const actionLabel = headerAction?.accessibilityLabel;
  const actionTestID = headerAction?.testID;
  const actionActive = headerAction?.active ?? false;
  useLayoutEffect(() => {
    if (!hasHelp && actionIcon === undefined) return;
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerButtons}>
          {actionIcon !== undefined && actionLabel !== undefined ? (
            <HeaderIconButton
              icon={actionIcon}
              accessibilityLabel={actionLabel}
              onPress={() => actionPress.current?.()}
              testID={actionTestID}
              active={actionActive}
            />
          ) : null}
          {hasHelp ? (
            <HeaderIconButton
              icon="help-circle-outline"
              accessibilityLabel={t("common.help")}
              onPress={() => setHelpIndex(0)}
              testID="header-help"
            />
          ) : null}
        </View>
      ),
    });
  }, [
    navigation,
    hasHelp,
    t,
    actionIcon,
    actionLabel,
    actionTestID,
    actionActive,
  ]);

  if (!isLoaded) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.page }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Screen edges={[]} style={{ paddingBottom: keyboardPadding }}>
      <View style={styles.stage}>
        <View style={styles.body}>
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {children}
          </ScrollView>
          {/* Laid over the bottom of the form, just above the start buttons:
            what the session this screen opened said as it closed ("Session
            quit", "Training ended", the AI game's "Game saved"). */}
          <ScreenNoticeSnackbar />
        </View>

        <BottomBar>
          {onStartTraining ? (
            <>
              <BottomBarCaption>{t("challenge.rules")}</BottomBarCaption>
              <ModeButtonRow
                secondary={{
                  title: t("common.training"),
                  icon: "infinite",
                  onPress: startOnce(onStartTraining),
                  testID: "start-training",
                }}
                primary={{
                  title: t("common.challenge"),
                  icon: "play",
                  onPress: startOnce(onStart),
                  testID: "start-challenge",
                }}
                disabled={startDisabled}
              />
            </>
          ) : (
            <Button
              title={startLabel ?? t("common.start")}
              icon="play"
              onPress={startOnce(onStart)}
              disabled={startDisabled}
              size="lg"
              fullWidth
              testID="start"
            />
          )}
        </BottomBar>
      </View>
      {modulePages.length > 0 && (
        <PagedSheet
          pages={modulePages}
          initialIndex={helpIndex}
          visible={helpOpen}
          onClose={closeHelp}
        />
      )}
      {helpPage && (
        <BottomSheet
          visible={helpOpen}
          onClose={closeHelp}
          title={t("common.help")}
        >
          <Text style={[styles.helpTitle, { color: colors.foreground }]}>
            {helpPage.title}
          </Text>
          <Text style={[styles.helpBody, { color: colors.foreground }]}>
            {helpPage.body}
          </Text>
        </BottomSheet>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerButtons: {
    flexDirection: "row",
    alignItems: "center",
  },
  // The one-page help sheet's title and body, as `PagedSheet` draws them.
  helpTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  helpBody: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  stage: {
    flex: 1,
  },
  body: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
});
