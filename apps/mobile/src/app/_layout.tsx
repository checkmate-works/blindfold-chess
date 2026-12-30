import { useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import * as Sentry from "@sentry/react-native";

import { SpotlightProvider, SpotlightScrim } from "../features/help/spotlight";
import { usePushRegistrationRefresh } from "../features/streak/use-push-registration-refresh";
import { initI18n } from "../i18n";
import { GamePreferencesProvider } from "../lib/game-preferences";
import { loadHapticsPreference } from "../lib/haptics";
import { initSentry, useSentryNavigationTracing } from "../lib/sentry";
import { ALL_MODULE_ROUTES } from "../navigation/module-routes";
import { moduleSetupScreens } from "../navigation/module-stack-screens";
import {
  SHEET_SCREEN_OPTIONS,
  useStackScreenOptions,
} from "../navigation/stack-options";
import { loadAppearancePreference, ThemeProvider, useTheme } from "../theme";

// Before any screen renders, so errors thrown while the app starts are sent.
initSentry();

/**
 * The tabs sit under every other root-stack screen, even when the app is
 * opened straight onto a deeper route (a link to an article, a restored
 * session): without this, that screen is the stack's only route and has no
 * back button, and a session's close has nowhere to go but its fallback.
 */
export const unstable_settings = {
  initialRouteName: "(tabs)",
};

function RootLayoutContent() {
  const { colors, isDark } = useTheme();
  const [i18nInitialized, setI18nInitialized] = useState(false);
  usePushRegistrationRefresh(i18nInitialized);

  // The haptics switch and the appearance are read with the language, so
  // that they are known before any screen can vibrate or is drawn (neither
  // rejects).
  useEffect(() => {
    Promise.all([
      initI18n(),
      loadHapticsPreference(),
      loadAppearancePreference(),
    ])
      .then(() => {
        setI18nInitialized(true);
      })
      .catch((error: unknown) => {
        console.error("Failed to initialize i18n:", error);
        setI18nInitialized(true);
      });
  }, []);

  if (!i18nInitialized) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: colors.page,
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return <RootStack isDark={isDark} />;
}

/**
 * The root native stack.
 *
 * @description
 * - `(tabs)` — the bottom tabs, each a stack holding only its entry screen.
 * - Detail screens (each module's setup at `practice/<slug>`, the AI-game
 *   setup at `play/ai-game`, a saved or published game under `play/games/`
 *   and `play/shared/`, articles under `learn/`, the dojo's ranks, guides,
 *   exams and requirements) are pushed here, above the tabs, so the tab
 *   bar hides on them and one detail can be opened from any tab.
 * - `learn/index` — the learn contents (the guides and articles by rank).
 *   Learn is not a tab: the contents are the dojo's "Learn" stage, so they
 *   are pushed here from the last row of a rank's screen and from a rank's
 *   "Learn" cell, like any other detail.
 * - `(session)` — timed sessions, results and training runs, presented as a
 *   full-screen modal. It has no swipe to dismiss, so a timed run cannot be
 *   abandoned by an accidental edge swipe; its screens close it with
 *   `useCloseSession`.
 * - The account's pages. Mypage itself is a tab (`(tabs)/mypage`, still at
 *   `/mypage`); the pages it opens — settings, help & about, My Records, its
 *   full results list, the leaderboards and each board, and the blocked
 *   members — are detail screens, pushed
 *   here rather than on the mypage tab's stack, so the tab bar hides on
 *   them as on every other detail, and the `(session)` modal can close onto
 *   them (`closeAndPush("/records")`). They are places to browse that lead on to other screens (My Records' "Take
 *   the Challenge" opens a setup), and only a screen on this stack can do
 *   that and still come back with the back button: a root-stack screen
 *   pushed from inside a modal opens under the modal on iOS, so the modal
 *   would have to close first and take the way back with it.
 * - `(account)` — welcome, sign-in, sign-up and username setup: a task that
 *   ends where it was opened from, as a stack inside one card-style modal,
 *   closed from its header.
 * - `glossary/[slug]` — a sheet as tall as the term (`formSheet` with a
 *   grabber, sized to its content): a term is read and dismissed without
 *   losing one's place, and can be opened from anywhere.
 * - `SpotlightScrim`, after the stack — the help sheet's spotlight: a shade
 *   with a hole over the part of the screen the open help page describes.
 *   It sits here, over every root-stack screen and its native header but
 *   under the OS's sheet, which nothing inside a screen could reach. The
 *   `(session)` modal is presented in front of it on iOS.
 */
function RootStack({ isDark }: { isDark: boolean }) {
  const { t } = useTranslation();
  const screenOptions = useStackScreenOptions();

  return (
    <>
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen
          name="auth-callback"
          options={{ headerShown: false, animation: "none" }}
        />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {moduleSetupScreens(t, ALL_MODULE_ROUTES)}
        <Stack.Screen
          name="practice/puzzle/mine"
          options={{ title: t("ownProblems.puzzle.title") }}
        />
        <Stack.Screen
          name="practice/puzzle/history"
          options={{ title: t("problemHistory.title") }}
        />
        {/* Suggesting patterns for a problem: the list of suggestions, the
          form, and the two pickers the form opens. */}
        <Stack.Screen
          name="practice/puzzle/edit-requests"
          options={{ title: t("problemEditRequests.title") }}
        />
        <Stack.Screen
          name="practice/puzzle/suggest"
          options={{ title: t("problemEditRequests.suggest.title") }}
        />
        <Stack.Screen
          name="practice/puzzle/suggest-themes"
          options={{ title: t("positionCompose.tags.themes") }}
        />
        <Stack.Screen
          name="practice/puzzle/suggest-chunks"
          options={{ title: t("positionCompose.tags.chunks") }}
        />
        <Stack.Screen
          name="practice/puzzle/drafts"
          options={{ title: t("puzzleCompose.drafts.title") }}
        />
        {/* Writing a puzzle: three steps, each its own route so that the
          system's Back moves between them, and the two pickers the last
          step opens. */}
        <Stack.Screen
          name="practice/puzzle/compose/position"
          options={{ title: t("puzzleCompose.steps.position") }}
        />
        <Stack.Screen
          name="practice/puzzle/compose/solution"
          options={{ title: t("puzzleCompose.steps.solution") }}
        />
        <Stack.Screen
          name="practice/puzzle/compose/details"
          options={{ title: t("puzzleCompose.steps.details") }}
        />
        {/* Editing a published one: a single screen, which opens the position
          and the solution above when they are to change. */}
        <Stack.Screen
          name="practice/puzzle/compose/edit"
          options={{ title: t("puzzleCompose.edit.title") }}
        />
        <Stack.Screen
          name="practice/puzzle/compose/themes"
          options={{ title: t("positionCompose.tags.themes") }}
        />
        <Stack.Screen
          name="practice/puzzle/compose/chunks"
          options={{ title: t("positionCompose.tags.chunks") }}
        />
        <Stack.Screen
          name="practice/position-memory/mine"
          options={{ title: t("ownProblems.memoryPosition.title") }}
        />
        <Stack.Screen
          name="practice/position-memory/history"
          options={{ title: t("problemHistory.title") }}
        />
        {/* Suggesting patterns for a problem: the list of suggestions, the
          form, and the two pickers the form opens. */}
        <Stack.Screen
          name="practice/position-memory/edit-requests"
          options={{ title: t("problemEditRequests.title") }}
        />
        <Stack.Screen
          name="practice/position-memory/suggest"
          options={{ title: t("problemEditRequests.suggest.title") }}
        />
        <Stack.Screen
          name="practice/position-memory/suggest-themes"
          options={{ title: t("positionCompose.tags.themes") }}
        />
        <Stack.Screen
          name="practice/position-memory/suggest-chunks"
          options={{ title: t("positionCompose.tags.chunks") }}
        />
        <Stack.Screen
          name="practice/position-memory/drafts"
          options={{ title: t("memoryCompose.drafts.title") }}
        />
        {/* Writing a position-memory problem: a puzzle's steps without the
          solution. */}
        <Stack.Screen
          name="practice/position-memory/compose/position"
          options={{ title: t("memoryCompose.steps.position") }}
        />
        <Stack.Screen
          name="practice/position-memory/compose/details"
          options={{ title: t("memoryCompose.steps.details") }}
        />
        <Stack.Screen
          name="practice/position-memory/compose/edit"
          options={{ title: t("memoryCompose.edit.title") }}
        />
        <Stack.Screen
          name="practice/position-memory/compose/themes"
          options={{ title: t("positionCompose.tags.themes") }}
        />
        <Stack.Screen
          name="practice/position-memory/compose/chunks"
          options={{ title: t("positionCompose.tags.chunks") }}
        />
        {/* The ways to start a game from elsewhere than the standard
          position, each opening the AI-game setup with the start it chose. */}
        <Stack.Screen
          name="play/ai-game/position"
          options={{ title: t("aiGame.starts.position.title") }}
        />
        <Stack.Screen
          name="play/ai-game/opening"
          options={{ title: t("aiGame.starts.opening.title") }}
        />
        <Stack.Screen
          name="play/ai-game/pgn"
          options={{ title: t("aiGame.starts.pgn.title") }}
        />
        <Stack.Screen
          name="play/games/index"
          options={{ title: t("gameHistory.title") }}
        />
        <Stack.Screen
          name="play/games/[id]"
          options={{ title: t("gameHistory.detailTitle") }}
        />
        {/* Publish or edit, named by the screen once it reads its params. */}
        <Stack.Screen name="play/games/publish" options={{ title: "" }} />
        {/* A published game is titled with its own title once it loads. */}
        <Stack.Screen name="play/shared/[id]" options={{ title: "" }} />
        <Stack.Screen
          name="play/shared/mine"
          options={{ title: t("sharedGames.list.mine") }}
        />
        <Stack.Screen
          name="dojo/ranks/[slug]"
          options={{ title: t("dojo.rankDetailTitle") }}
        />
        <Stack.Screen name="dojo/exams/[rank]" options={{ title: "" }} />
        <Stack.Screen
          name="dojo/exams/[rank]/[problem]"
          options={{ title: "" }}
        />
        {/* Named after its rank, set by the screen like the guide's. */}
        <Stack.Screen name="dojo/requirements/[rank]" options={{ title: "" }} />
        {/* The guide names its rank in the title, set by the screen. */}
        <Stack.Screen name="dojo/guides/[rank]" options={{ title: "" }} />
        <Stack.Screen
          name="learn/index"
          options={{ title: t("learn.title") }}
        />
        <Stack.Screen name="learn/[slug]" options={{ title: "" }} />
        <Stack.Screen
          name="learn/glossary/index"
          options={{ title: t("glossary.title") }}
        />
        <Stack.Screen name="glossary/[slug]" options={SHEET_SCREEN_OPTIONS} />
        <Stack.Screen
          name="announcements/index"
          options={{ title: t("announcements.title") }}
        />
        {/* Named after the announcement, set by the screen. */}
        <Stack.Screen name="announcements/[slug]" options={{ title: "" }} />
        <Stack.Screen
          name="articles/index"
          options={{ title: t("articles.title") }}
        />
        {/* Named after the article, set by the screen. */}
        <Stack.Screen name="articles/[slug]" options={{ title: "" }} />
        <Stack.Screen
          name="my-articles/index"
          options={{ title: t("articles.write.listTitle") }}
        />
        <Stack.Screen
          name="my-articles/new"
          options={{ title: t("articles.write.newTitle") }}
        />
        <Stack.Screen
          name="my-articles/[id]"
          options={{ title: t("articles.write.editTitle") }}
        />
        <Stack.Screen
          name="notifications"
          options={{ title: t("notifications.title") }}
        />
        <Stack.Screen name="settings" options={{ title: t("tabs.settings") }} />
        <Stack.Screen name="about" options={{ title: t("about.title") }} />
        <Stack.Screen
          name="licenses/index"
          options={{ title: t("licenses.title") }}
        />
        {/* Named after the package, set by the screen. */}
        <Stack.Screen name="licenses/[key]" options={{ title: "" }} />
        <Stack.Screen
          name="delete-account"
          options={{ title: t("deleteAccount.title") }}
        />
        <Stack.Screen name="records" options={{ title: t("records.title") }} />
        <Stack.Screen
          name="records-results"
          options={{ title: t("records.results.title") }}
        />
        <Stack.Screen
          name="ranks"
          options={{ title: t("leaderboard.title") }}
        />
        {/* The board's name is the title, set by the screen once it reads
            its params. */}
        <Stack.Screen
          name="leaderboard/[module]/[key]"
          options={{ title: "" }}
        />
        <Stack.Screen
          name="members/[username]/index"
          options={{ title: t("memberProfile.title") }}
        />
        <Stack.Screen
          name="members/[username]/games"
          options={{ title: t("memberProfile.games") }}
        />
        <Stack.Screen
          name="members/[username]/posts"
          options={{ title: t("topics.memberPosts") }}
        />
        <Stack.Screen
          name="members/[username]/articles"
          options={{ title: t("articles.memberSection") }}
        />
        <Stack.Screen name="liked" options={{ title: t("liked.title") }} />
        <Stack.Screen
          name="chunks/index"
          options={{ title: t("chunks.title") }}
        />
        <Stack.Screen
          name="chunks/mine"
          options={{ title: t("chunks.list.mine") }}
        />
        <Stack.Screen
          name="chunks/new"
          options={{ title: t("chunks.form.newTitle") }}
        />
        <Stack.Screen name="chunks/[slug]/index" options={{ title: "" }} />
        <Stack.Screen
          name="chunks/[slug]/edit"
          options={{ title: t("chunks.form.editTitle") }}
        />
        <Stack.Screen
          name="chunks/[slug]/suggest"
          options={{ title: t("chunks.suggest.title") }}
        />
        <Stack.Screen
          name="chunks/[slug]/edit-requests"
          options={{ title: t("chunks.editRequests.title") }}
        />
        <Stack.Screen
          name="topics/index"
          options={{ title: t("topics.title") }}
        />
        {/* The square, the opening's name and "Post" are the titles, set by
            each screen once it reads its params. */}
        <Stack.Screen name="topics/squares/[square]" options={{ title: "" }} />
        <Stack.Screen name="topics/openings/[slug]" options={{ title: "" }} />
        <Stack.Screen name="topics/posts/[postId]" options={{ title: "" }} />
        <Stack.Screen
          name="blocked-players"
          options={{ title: t("moderation.blockedPlayers.title") }}
        />
        <Stack.Screen
          name="(account)"
          options={{ headerShown: false, presentation: "modal" }}
        />
        <Stack.Screen
          name="(session)"
          options={{ headerShown: false, presentation: "fullScreenModal" }}
        />
      </Stack>
      <SpotlightScrim />
      <StatusBar style={isDark ? "light" : "dark"} />
    </>
  );
}

function RootLayout() {
  useSentryNavigationTracing();
  // react-native-gesture-handler's gestures (the saved games' swipe to
  // delete) only work under its root view.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <SpotlightProvider>
            <GamePreferencesProvider>
              <RootLayoutContent />
            </GamePreferencesProvider>
          </SpotlightProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

// Sentry.wrap ends the app-start measurement when the root mounts and leaves a
// breadcrumb for each touch, so an error shows what was tapped before it.
// Render errors need no boundary here: one that no screen catches reaches the
// global handler, which Sentry reports as a fatal error.
export default Sentry.wrap(RootLayout);
