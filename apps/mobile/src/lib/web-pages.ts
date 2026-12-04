import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";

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
  void Linking.openURL(webPageUrl(path, locale));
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
