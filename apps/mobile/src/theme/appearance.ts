import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Appearance, type ColorSchemeName } from "react-native";

/**
 * The player's appearance choice: follow the OS, or always light, or always
 * dark. The same three choices, in the same order, as the web app's theme
 * setting.
 */
export const APPEARANCE_PREFERENCES = ["system", "light", "dark"] as const;
export type AppearancePreference = (typeof APPEARANCE_PREFERENCES)[number];

const STORAGE_KEY = "APPEARANCE_PREFERENCE";

let preference: AppearancePreference = "system";
const listeners = new Set<() => void>();

function isAppearancePreference(value: unknown): value is AppearancePreference {
  return APPEARANCE_PREFERENCES.includes(value as AppearancePreference);
}

/**
 * Hands the choice to the OS as the app's own interface style, so that the
 * parts the OS draws (the tab bar, headers, alerts, the keyboard, date
 * pickers) switch together with the parts the app paints from
 * `useTheme().colors`. `"auto"` removes the override, so the app follows the
 * system setting again. On the web build `react-native-web` has no override
 * and this does nothing; `ThemeProvider` reads the preference itself, so the
 * app's own colours switch there too.
 */
function applyToOS(value: AppearancePreference): void {
  try {
    Appearance.setColorScheme(value === "system" ? "auto" : value);
  } catch {
    // An override the platform cannot apply leaves the OS parts on the
    // system style; the app's own colours still follow the choice.
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

/**
 * Reads the stored choice into memory and applies it. Called once at
 * startup, before the first screen is drawn. Anything that is not one of
 * the three choices (nothing stored, a read that failed) means "system",
 * the default. Never rejects.
 */
export async function loadAppearancePreference(): Promise<void> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  preference = isAppearancePreference(stored) ? stored : "system";
  applyToOS(preference);
  notify();
}

/** Changes the appearance at once and keeps the choice on the device. */
export function setAppearancePreference(value: AppearancePreference): void {
  preference = value;
  applyToOS(value);
  notify();
  void AsyncStorage.setItem(STORAGE_KEY, value).catch(() => {});
}

export function getAppearancePreference(): AppearancePreference {
  return preference;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current choice, for the settings row and `ThemeProvider`. */
export function useAppearancePreference(): AppearancePreference {
  return useSyncExternalStore(
    subscribe,
    getAppearancePreference,
    getAppearancePreference,
  );
}

/**
 * Whether the app is drawn dark: the forced scheme, or under "system" the
 * scheme the OS reports.
 */
export function resolveIsDark(
  value: AppearancePreference,
  systemScheme: ColorSchemeName | null | undefined,
): boolean {
  return value === "system" ? systemScheme === "dark" : value === "dark";
}

export function resetAppearanceForTests(): void {
  preference = "system";
  listeners.clear();
}
