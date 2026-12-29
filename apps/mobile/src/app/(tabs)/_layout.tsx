import MaterialCommunityIcons from "@react-native-vector-icons/material-design-icons";
import { NativeTabs } from "expo-router/native-tabs";
import { Redirect } from "expo-router";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";

import { useInProgressGameCount } from "../../features/game-history/useInProgressGameCount";
import { useOnboardingStatus } from "../../hooks/useOnboardingStatus";
import { TAB_ICONS } from "../../navigation/tab-icons";

import { useTheme } from "../../theme";

/**
 * The Material icon a tab shows on Android, as `NativeTabs.Trigger.Icon`'s
 * `src`.
 *
 * @description
 * Left out in the web export (`npx expo export --platform web`, used to look
 * at layouts in a browser): `VectorIcon` renders its glyph to an image with
 * `expo-font`'s `renderToImageAsync`, which has no web implementation and
 * throws on every tab screen. The web's tab strip shows the labels alone.
 */
function materialTabIcon(tab: keyof typeof TAB_ICONS) {
  if (Platform.OS === "web") return undefined;
  return (
    <NativeTabs.Trigger.VectorIcon
      family={MaterialCommunityIcons}
      name={TAB_ICONS[tab].material}
    />
  );
}

/**
 * The app's tabs: Home, Dojo, Play, Practice, Mypage.
 *
 * @description
 * The tab bar is the OS's own (`NativeTabs`, a `UITabBarController` on iOS
 * and a Material 3 navigation bar on Android) rather than a JS-drawn bar.
 * On iOS 26 that is the floating Liquid Glass bar, which shrinks as the
 * content scrolls down (`minimizeBehavior`); on older iOS it is the standard
 * translucent bar. The colors set here reach Android only partly and iOS
 * hardly at all — the OS paints the bar's background and separator itself.
 *
 * The OS also decides where the bar goes, and nothing here moves it.
 * Checked on iPadOS 26.5 and Android 16: it is at the bottom on phones, on
 * an Android tablet (a Pixel Tablet at 1280×800dp keeps the bottom bar
 * rather than turning it into a navigation rail) and in an iPad window
 * narrow enough to be compact (about 660pt); in a wide iPad window (an
 * iPad Air 11 full screen, upright or on its side) it is a pill at the top
 * centre, on the same row as the header's title. Texts that point at the
 * tabs therefore name them and never say where they are.
 *
 * `sidebarAdaptable` is left off on purpose. The top tabs are iPadOS's
 * standard look for a wide window and nothing in the app breaks under them,
 * while a sidebar changes how every screen is laid out (a column beside the
 * content rather than a bar over it), which would be a design of its own,
 * not a tab-bar option. Tried on an iPad Air 11 (iPadOS 26.5, on its side):
 * the sidebar opens over the screen and the content does not move aside,
 * so it covers the filter chips and the left column of a two-column list
 * until it is closed.
 *
 * The selected tab is ink (`colors.foreground`), unselected labels are
 * muted, and Android's selection pill is the neutral `colors.muted`. Colour
 * is kept for the primary button and text actions, so the screen's main
 * action is the one coloured control on it; a coloured tab bar would
 * compete with it.
 *
 * Five is the most the iOS bar shows before folding the rest into a "More"
 * tab, so making mypage a tab meant giving one up, and Learn is the one
 * folded into the dojo. Its contents are the guides and articles by rank,
 * in ladder order: what each rank's "Learn" stage holds. They are opened
 * from the dojo (a rank's "Learn" cell and the last row of a rank's
 * screen) as a root-stack screen, and a guide or article is reached
 * directly from the dojo's next step, a rank's screen and a practice
 * setup's related articles, so all that is lost is a tap or two on the
 * contents. The other ways to five were
 * turned down: dropping home would leave the introduction and its tour
 * with nowhere to land, and "what to do now" with no first screen; merging
 * play into practice would mean rebuilding the practice list; and melting
 * mypage into home would crowd home, which leads with the one thing to do
 * now. Mypage is last, and holds the account, settings and Help & About.
 *
 * The web is not copied here: it keeps Learn as its own item and opens
 * mypage from the avatar menu, but it has no five-tab limit, and the app
 * ports the web's features, not its look.
 *
 * The dojo sits next to home because the rank ladder is the app's spine —
 * nearly every practice module is a step on it, and the practice tab opens
 * with a row into it (`DojoEntry`). Play is in the middle: where the bar is
 * at the bottom, that is the easiest tab to reach with a thumb. Home's card (`VsAiCard`) resumes the latest game or
 * starts one; the tab has the other games and the other ways to start.
 *
 * The play tab's badge counts the AI games still in progress (saved games
 * without a result), so a game left part way is not forgotten. At 0 the
 * `Badge` element is left out altogether rather than given `hidden`:
 * expo-router sets the tab's badge text from any non-empty children and
 * reads `hidden` only when there are none, so `hidden` with "0" inside
 * still drew a "0" badge. The badge is grey (`mutedForeground`) rather
 * than the OS's red: red reads as an alert that needs handling, and a paused game is only a
 * reminder; blue is kept for the main action. On iOS only the badge's fill
 * can be set — its text is always white — so a softer pale badge is not an
 * option there.
 *
 * Icons: iOS uses SF Symbols (filled when selected); Android has no symbol
 * set in the OS, so it gets Material Community Icons rendered to an image by
 * `VectorIcon`, passed as `src` (on iOS `sf` takes priority over `src`). The
 * names are in `navigation/tab-icons.ts`, shared with screens that stand for a
 * tab (the introduction's slides).
 *
 * Each tab is a stack holding only its entry screen, so that the entry
 * screen gets the native-stack header. Detail screens (a practice module's
 * setup, the AI-game setup, an article) are pushed on the root stack in
 * `app/_layout.tsx`, above the tabs, so the tab bar hides on them and the
 * same detail can be opened from several tabs without being duplicated in
 * each tab's stack.
 *
 * `NativeTabs` (`expo-router/native-tabs`, `unstable-native-tabs` before
 * SDK 58) has changed shape between SDKs; re-check these props whenever the
 * Expo SDK is upgraded.
 *
 * The tabs are the app's entry (`/` is the home tab), so this layout is
 * also where a first launch is sent to the introduction. Nothing renders
 * while the flag loads, which takes one AsyncStorage read.
 */
export default function TabsLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { isLoading, hasCompleted } = useOnboardingStatus();
  const inProgressGames = useInProgressGameCount();

  if (isLoading) return null;
  if (!hasCompleted) return <Redirect href="/onboarding" />;

  return (
    <NativeTabs
      tintColor={colors.foreground}
      minimizeBehavior="onScrollDown"
      badgeBackgroundColor={colors.mutedForeground}
      labelStyle={{
        default: {
          fontSize: 11,
          fontWeight: "600",
          color: colors.mutedForeground,
        },
        selected: {
          fontSize: 11,
          fontWeight: "600",
          color: colors.foreground,
        },
      }}
      // Android only from here on.
      backgroundColor={colors.card}
      labelVisibilityMode="labeled"
      indicatorColor={colors.muted}
    >
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>{t("tabs.home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={TAB_ICONS.home.sf}
          src={materialTabIcon("home")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="dojo">
        <NativeTabs.Trigger.Label>{t("tabs.dojo")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={TAB_ICONS.dojo.sf}
          src={materialTabIcon("dojo")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="play">
        <NativeTabs.Trigger.Label>{t("tabs.play")}</NativeTabs.Trigger.Label>
        {inProgressGames > 0 && (
          <NativeTabs.Trigger.Badge>
            {String(inProgressGames)}
          </NativeTabs.Trigger.Badge>
        )}
        <NativeTabs.Trigger.Icon
          sf={TAB_ICONS.play.sf}
          src={materialTabIcon("play")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="practice">
        <NativeTabs.Trigger.Label>
          {t("tabs.practice")}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={TAB_ICONS.practice.sf}
          src={materialTabIcon("practice")}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="mypage">
        <NativeTabs.Trigger.Label>{t("tabs.mypage")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={TAB_ICONS.mypage.sf}
          src={materialTabIcon("mypage")}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
