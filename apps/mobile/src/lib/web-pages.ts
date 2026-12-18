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
 * Every web app page the app links to opens here, for three reasons.
 *
 * Some pages show kinds of other members' content the app does not (a
 * public profile with its avatar and bio, comments). Drawn inside the app,
 * they would become the app's own user-generated content, which the app
 * stores accept only where it can be filtered, reported and blocked; the
 * app shows other members only by name and checked avatar, on its
 * leaderboards and as a featured problem's author.
 *
 * Some rely on the browser's own sign-in (password reset). On iOS the
 * in-app browser does not share Safari's cookies.
 *
 * And every page of the web app, the contact and legal pages included,
 * carries the site's bottom tab bar and footer, which link to the web's
 * support page, where a payment is taken through Stripe. Opened in the
 * in-app browser (SFSafariViewController on iOS), such a page would put a
 * path from inside the app to a payment outside it, which App Store Review
 * Guideline 3.1.1(a) does not allow outside the United States. The web
 * cannot hide the link for the app's visitors: the in-app browser sends
 * the same User-Agent as Safari. Marking the URL for the web to hide the
 * link was rejected too: the mark is lost on the first navigation, and the
 * statically generated pages would need a second script that runs before
 * paint. So a web app page always opens in the system browser, and there
 * is deliberately no function that opens one in the in-app browser or a
 * WebView (`react-native-webview` is in the app only to run the Stockfish
 * engine).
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
 * Opens any URL in the in-app browser: an open-source package's
 * repository, from the licenses screen.
 *
 * @description
 * Never used for a page of the web app: those open through `openWebPage`,
 * in the system browser, since their tab bar and footer link to the web's
 * payment page (the reasons are on `openWebPage`).
 */
export function openUrlInApp(url: string, controlsColor?: string): void {
  void WebBrowser.openBrowserAsync(url, {
    controlsColor,
    dismissButtonStyle: "done",
  });
}
