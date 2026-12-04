import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * `userInterfaceStyle` in `app.json` reaches Android only through
 * `expo-system-ui`. Without the package, prebuild prints a warning and
 * writes nothing: iOS takes the declared style from its Info.plist, while
 * Android's own sheets, tabs and alerts would not follow the player's
 * appearance setting (`theme/appearance.ts`, which hands the choice to the
 * OS with `Appearance.setColorScheme`). The build still passes, which is why
 * the pairing is held here.
 */
describe("userInterfaceStyle", () => {
  const root = join(__dirname, "../..");
  const appJson = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as {
    expo: { userInterfaceStyle?: string };
  };
  const packageJson = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as { dependencies: Record<string, string> };

  it("lets the appearance setting choose light or dark", () => {
    expect(appJson.expo.userInterfaceStyle).toBe("automatic");
  });

  it("has the package that applies it on Android", () => {
    expect(packageJson.dependencies).toHaveProperty("expo-system-ui");
  });
});
