import * as Clipboard from "expo-clipboard";
import * as WebBrowser from "expo-web-browser";
import i18n from "i18next";
import { Alert, Linking } from "react-native";

/** The production web app; the pages the app links to live there. */
export const WEB_ORIGIN = "https://www.blindfold-chess.online";

/** A web page's URL in the app's language: every web route starts with the locale. */
function webPageUrl(path: string, locale: string): string {
  return `${WEB_ORIGIN}/${locale}${path}`;
}

/**
 * Opens a page of the web app in the system browser, outside the app.
 *
 * @description
 * For the pages that show other users (the leaderboards, a public profile)
 * and the ones that rely on the browser's own sign-in (password reset). A
 * page with other users' names or posts in it drawn inside the app would
 * make them the app's own user-generated content, so these never open in a
 * WebView or the in-app browser.
 */
export function openWebPage(path: string, locale: string): void {
  openExternalUrl(webPageUrl(path, locale));
}

/**
 * Opens a URL in the system browser, outside the app: a web app page
 * through `openWebPage`, or another site (a link in an article, Lichess's
 * analysis board). The only place the app calls `Linking.openURL`.
 *
 * @description
 * The system can refuse. On iOS, `UIApplication.openURL` reports failure
 * when no app takes the link — the default browser restricted by Screen
 * Time or device management, or removed — and on Android when no activity
 * handles the intent. React Native turns that into a rejected promise
 * (`Unable to open URL: …` on iOS). Left unhandled, the tap does nothing the
 * player can see and the rejection reaches Sentry as an error no code change
 * can fix. So a refusal shows an alert that says the browser did not open
 * and gives the address, with a button that copies it, for the player to
 * open some other way.
 *
 * The fallback is not the in-app browser: the pages `openWebPage` serves
 * must not be drawn inside the app (see there), and when the system refuses
 * every browser, the in-app one is no more likely to open.
 *
 * Seen in production on iOS from the sign-in screen's forgot-password link
 * (Sentry BLINDFOLD-CHESS-MOBILE-1).
 */
export function openExternalUrl(url: string): void {
  Linking.openURL(url).catch(() => showOpenFailedAlert(url));
}

function showOpenFailedAlert(url: string): void {
  Alert.alert(
    i18n.t("externalLink.openFailedTitle"),
    i18n.t("externalLink.openFailedMessage", { url }),
    [
      { text: i18n.t("externalLink.close"), style: "cancel" },
      {
        text: i18n.t("externalLink.copyLink"),
        isPreferred: true,
        onPress: () => void Clipboard.setStringAsync(url),
      },
    ],
  );
}

/**
 * Opens a page of the web app in the in-app browser (SFSafariViewController
 * on iOS, a Custom Tab on Android), over the current screen.
 *
 * @description
 * For the information pages that hold only the service's own text
 * (contact, terms, privacy): the player reads them without leaving the app,
 * and Done returns to the screen underneath. On iOS the in-app browser does
 * not share Safari's cookies, so a page that needs the player signed in on
 * the web goes through `openWebPage` instead.
 *
 * The in-app browser is the platform's own, not a WebView laid out as one
 * of the app's screens. No web page opens in a WebView:
 * `react-native-webview` is in the app only to run the Stockfish engine.
 */
export function openWebPageInApp(
  path: string,
  locale: string,
  controlsColor?: string,
): void {
  openUrlInApp(webPageUrl(path, locale), controlsColor);
}

/**
 * Opens any URL in the in-app browser: an open-source package's
 * repository, from the licenses screen.
 */
export function openUrlInApp(url: string, controlsColor?: string): void {
  void WebBrowser.openBrowserAsync(url, {
    controlsColor,
    dismissButtonStyle: "done",
  });
}
