import { banPlugins } from "./ban-plugin.js";

const MESSAGE =
  "Vibration goes through apps/mobile/src/lib/haptics.ts: call the function named for what happened (answerHaptics, moveRejectedHaptics, ...) or add one there. That module is where the player's off switch acts and where each event is given its iOS pattern and its Android feedback constant.";

/**
 * Lint-ban on vibrating the device from anywhere in apps/mobile but
 * `src/lib/haptics.ts`.
 *
 * That module exposes one function per thing that happened and is the only
 * place that calls `expo-haptics`. Three properties depend on it staying
 * the only place:
 *
 * - The player's switch in Settings silences every vibration, because every
 *   vibration passes the one check in that module. A direct call elsewhere
 *   keeps buzzing after the player turned vibration off.
 * - One event feels the same on every screen, because the pattern is chosen
 *   by the event's function and not by each caller.
 * - On Android only the system's feedback constants are played. A direct
 *   `impactAsync` / `notificationAsync` / `selectionAsync` call there drives
 *   the vibrator with a fixed waveform instead, and React Native's
 *   `Vibration` does the same on both platforms — which is why it is banned
 *   by the same rule and not left as a way around the first one.
 *
 * The rule is `ban/direct-haptics` (see `ban-plugin.js` for why each ban has
 * its own rule name). It must be active in both configs that lint the app:
 * `apps/mobile/eslint.config.mjs` (editor / `pnpm lint`, cwd = the package)
 * and the repo-root `eslint.config.mjs` (lint-staged pre-commit, cwd = root).
 *
 * Test files are covered: a screen's test mocks `src/lib/haptics`, the
 * module it actually depends on. The one exempt test is the module's own,
 * which mocks the library to check what the module asks of it.
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/mobile/'` in the root config).
 */
export function directHapticsBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      ignores: [
        `${prefix}src/lib/haptics.ts`,
        `${prefix}src/lib/haptics.test.ts`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/direct-haptics": [
          "error",
          {
            paths: [
              { name: "expo-haptics", message: MESSAGE },
              {
                name: "react-native",
                importNames: ["Vibration"],
                message: MESSAGE,
              },
            ],
            patterns: [
              {
                group: ["expo-haptics/*", "react-native/Libraries/Vibration/*"],
                message: MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
}
