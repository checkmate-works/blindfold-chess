import { isSupportedLocale } from "@blindfold-chess/features/locale";

/**
 * Where a link in a learn article's or an announcement's markdown leads.
 *
 * - `tab`: one of the app's tabs (the bare list, maybe narrowed by a query).
 * - `screen`: an app screen pushed on the root stack.
 * - `external`: another site, by its absolute URL.
 * - `web`: a page of the web app the app has no screen for, by its path on
 *   the web origin; the caller opens it in the browser.
 * - `none`: nothing the app can open (`mailto:`, a bare `#anchor`, …).
 */
export type LinkTarget =
  | { kind: "tab"; path: string }
  | { kind: "screen"; path: string }
  | { kind: "external"; url: string }
  | { kind: "web"; path: string }
  | { kind: "none" };

/**
 * Sorts a markdown link's `href` into a {@link LinkTarget}.
 *
 * @description
 * Markdown written for the web often links to a page of the site by its
 * path alone (`/en/android-beta`), which the browser resolves against the
 * page's origin. The app has no origin to resolve against, so a path the
 * app has no screen for opens on the web app instead; before, such a link
 * was drawn as a link and did nothing when pressed (the Android early-access
 * announcement, December 2026).
 *
 * `/articles` and `/articles/<slug>` are the app's articles list and article
 * screen, whichever kind of article the slug names; a `?page=` on the list
 * is dropped, as the app's list has no pages to address.
 *
 * Paths the web writes with its locale segment first (`/ja/learn/…`) are
 * matched against the app's screens without it, since the app's routes carry
 * no locale; the web path keeps it, as the web's routes do.
 */
export function linkTarget(href: string): LinkTarget {
  if (/^https?:\/\//.test(href)) return { kind: "external", url: href };
  if (!href.startsWith("/") || href.startsWith("//")) return { kind: "none" };
  const appPath = withoutLocale(href);
  if (/^\/(learn|practice|play)(\?|$)/.test(appPath)) {
    return { kind: "tab", path: appPath };
  }
  if (
    /^\/(learn|practice|play|announcements|articles)(\/|$|\?)/.test(appPath)
  ) {
    return { kind: "screen", path: appPath };
  }
  return { kind: "web", path: href };
}

/** The path with a leading supported-locale segment (`/ja`, `/pt-BR`) removed. */
function withoutLocale(path: string): string {
  const match = path.match(/^\/([^/?#]+)(?=[/?#]|$)/);
  if (!match || !isSupportedLocale(match[1])) return path;
  return path.slice(match[0].length) || "/";
}
