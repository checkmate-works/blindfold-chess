import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative, sep } from "path";
import { describe, expect, it } from "vitest";

/**
 * Every route under `src/app/` draws through one of the frames that put a
 * screen's content in the content column (`CONTENT_MAX_WIDTH`, centred).
 *
 * The cap is applied by these frames and by nothing else: no screen writes
 * it itself, and feature code does not read the window's width, so a screen
 * cannot size or centre its own column either. That holds only while every
 * screen goes through a frame. A new route that renders a bare `ScrollView`
 * or `View` breaks nothing on a phone, where the column is the full width,
 * and quietly stretches its content across a tablet's or a wide window's
 * whole width. Nothing else would catch it, so this checks the source.
 *
 * It reads the route's imports rather than rendering it: rendering every
 * route would need each one's data, navigation and native modules mocked,
 * and a route that imports a frame and then does not use it would fail lint
 * (unused import) before it got here.
 */
const APP_DIR = join(__dirname, "..", "..", "app");

/**
 * The components that frame a screen. `Screen` and `TabScrollView` apply
 * the column; the `Practice*Screen` parts, `ProblemDetailScreen`,
 * `ProblemHistoryScreen` (every state of it, loading and failed included), the
 * screens that write or edit a problem (`Compose*Screen`, `EditProblemScreen`,
 * `DraftsScreen`), those of
 * the pattern suggestions for one (`ProblemEditRequestsScreen`,
 * `ProblemSuggestScreen`, `Suggest*Screen`) and
 * `OnboardingScreen` are built on `Screen` (the introduction's sideways
 * pager pages by the column's width, not the window's); `SessionScreen` is `Screen` for a session with
 * a board, which keeps the column except where it divides a landscape
 * tablet's window into a board pane and a controls pane, each sized by the
 * frame; and `TabTourScrollView` is `TabScrollView`
 * inside the help tour's spotlight stage, used by the tab pages that have a
 * tour.
 */
const FRAMES = [
  "Screen",
  "SessionScreen",
  "TabScrollView",
  "TabTourScrollView",
  "PracticeSetupScreen",
  "PracticeSessionScreen",
  "PracticeTrainingScreen",
  "PracticeResultScreen",
  "OnboardingScreen",
  "ProblemDetailScreen",
  "ProblemHistoryScreen",
  "ComposePositionScreen",
  "ComposeDetailsScreen",
  "EditProblemScreen",
  "ComposeThemesScreen",
  "ComposeChunksScreen",
  "DraftsScreen",
  "ProblemEditRequestsScreen",
  "ProblemSuggestScreen",
  "SuggestThemesScreen",
  "SuggestChunksScreen",
] as const;

/**
 * Routes that need no frame, each with the reason. A route belongs here
 * only when it draws no page of its own or its page is sized by something
 * other than the window; a screen that merely has not been wrapped yet does
 * not.
 */
const FRAMELESS_ROUTES: Record<string, string> = {
  "auth-callback.tsx":
    "Renders nothing: it only steps back from the sign-in redirect's deep link.",
  "glossary/[slug].tsx":
    "A form sheet sized to its content: the OS sets the sheet's width (on " +
    "iPad a card narrower than the window), and Screen's flex: 1 would " +
    "have no height to fill in a sheet as tall as its content.",
};

/** Route files: `.tsx` under `app/`, without layouts and `+` special files. */
function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routeFiles(path);
    if (!name.endsWith(".tsx")) return [];
    if (name === "_layout.tsx" || name.startsWith("+")) return [];
    return [relative(APP_DIR, path).split(sep).join("/")];
  });
}

/** Names a module imports as values (type-only imports left out). */
function importedNames(source: string): Set<string> {
  const names = new Set<string>();
  const statements = source.matchAll(
    /import\s+(?!type\s)([\s\S]*?)\s+from\s+["'][^"']+["']/g,
  );
  for (const [, clause] of statements) {
    const braces = /\{([\s\S]*)\}/.exec(clause ?? "");
    const defaultName = /^([A-Za-z_$][\w$]*)/.exec(clause ?? "");
    if (defaultName?.[1]) names.add(defaultName[1]);
    for (const spec of braces?.[1]?.split(",") ?? []) {
      const trimmed = spec.trim();
      if (!trimmed || trimmed.startsWith("type ")) continue;
      // `Screen as Frame` still brings in Screen.
      const imported = trimmed.split(/\s+as\s+/)[0];
      if (imported) names.add(imported);
    }
  }
  return names;
}

const ROUTES = routeFiles(APP_DIR);

describe("route frames", () => {
  it("finds the routes", () => {
    expect(ROUTES.length).toBeGreaterThan(0);
  });

  it.each(ROUTES.filter((route) => !(route in FRAMELESS_ROUTES)))(
    "%s draws through a frame that caps its content at the column",
    (route) => {
      const names = importedNames(readFileSync(join(APP_DIR, route), "utf8"));
      expect(
        FRAMES.some((frame) => names.has(frame)),
        `app/${route} imports none of ${FRAMES.join(", ")}. A screen ` +
          "draws through a frame that applies the content column; without " +
          "one its content stretches across the whole width of a wide " +
          "window. Wrap it in Screen (pick edges as Screen's TSDoc says), " +
          "or, if it draws no page of its own, add it to FRAMELESS_ROUTES " +
          "with the reason.",
      ).toBe(true);
    },
  );

  it.each(Object.keys(FRAMELESS_ROUTES))(
    "%s, listed as frameless, is still a route",
    (route) => {
      expect(
        ROUTES,
        `FRAMELESS_ROUTES lists app/${route}, which is not a route any more; remove the entry.`,
      ).toContain(route);
    },
  );
});
