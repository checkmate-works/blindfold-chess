import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * `userInterfaceStyle` in `app.json` reaches Android only through
 * `expo-system-ui`. Without the package, prebuild prints a warning and
 * writes nothing: iOS is pinned to the declared style through its
 * Info.plist, while Android keeps following the device, so a phone in dark
 * mode draws the whole app, and the OS's own sheets, tabs and alerts, in
 * the dark palette no release has been checked in. The build still passes,
 * which is why the pairing is held here.
 */
describe("userInterfaceStyle", () => {
  const root = join(__dirname, "../..");
  const appJson = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as {
    expo: { userInterfaceStyle?: string };
  };
  const packageJson = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as { dependencies: Record<string, string> };

  it("is pinned to light", () => {
    expect(appJson.expo.userInterfaceStyle).toBe("light");
  });

  it("has the package that applies it on Android", () => {
    expect(packageJson.dependencies).toHaveProperty("expo-system-ui");
  });
});
