import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { surfaceColors } from "./surface";

/**
 * The native splash is drawn by the OS before any JavaScript runs, so its
 * colours are literals in `app.json` rather than reads of the theme. In dark
 * mode the first screen the app paints is `colors.page`; a splash of any
 * other colour flashes at the hand-over. The light splash keeps the cream of
 * the app icon (`#fffbf5`), which the white page has never matched, so only
 * the dark one is held to the page here.
 *
 * The logo is navy line art with cream fills. On the dark page the navy
 * would vanish, so `assets/splash-icon-dark.png` turns the lines cream and
 * leaves the fills transparent: the same mark, as legible on the dark page
 * as the light splash is on cream.
 */
describe("splash screen", () => {
  type SplashPlugin = [
    "expo-splash-screen",
    { backgroundColor: string; dark?: { backgroundColor?: string } },
  ];
  const appJson = JSON.parse(
    readFileSync(join(__dirname, "../../app.json"), "utf8"),
  ) as { expo: { plugins: (string | [string, unknown])[] } };
  const splash = appJson.expo.plugins.find(
    (plugin): plugin is SplashPlugin =>
      Array.isArray(plugin) && plugin[0] === "expo-splash-screen",
  );

  it("is painted in the dark page colour in dark mode", () => {
    expect(splash?.[1].dark?.backgroundColor?.toLowerCase()).toBe(
      surfaceColors.dark.page.toLowerCase(),
    );
  });
});
