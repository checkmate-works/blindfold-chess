import { banPlugins } from "./ban-plugin.js";

const MESSAGE =
  "A screen takes the player's moves through `useMoveInput` and `MoveInputDock`, both imported from `features/move-input` (its index), not by wiring `ButtonInput`, the voice hooks or the dock's internals itself. The input methods are fixed in that one place for every screen; a screen that wires its own keypad and voice drifts from the others in how voice starts, stops and falls back to the keys.";

/**
 * Lint-ban on a screen (`src/app/**` in apps/mobile) building its own move
 * input out of the parts that `features/move-input` already assembles.
 *
 * Every screen where the player enters moves (AI game, puzzle, recall) goes
 * through one hook, `useMoveInput`, and one component, `MoveInputDock`,
 * exported from `features/move-input/index.ts`. The hook owns the keypad's
 * handle, the voice session and the choice between them; the dock lays them
 * out. A fix to an input method made there reaches every screen at once.
 * Before they existed each screen placed `ButtonInput` and wired the voice
 * hooks itself, and voice behaved a little differently on each. Without a
 * ban the next screen that needs move input would copy one of those wirings
 * again, so this rule is what keeps the dock the only way in.
 *
 * Banned from screens:
 * - `ButtonInput` (and its handle type) from the `ai-game/components` index,
 *   and anything from the `ai-game/components/ButtonInput` module. The
 *   component stays in `features/` for the help illustrations and the keypad
 *   practice, which are not move input for a game.
 * - `voice-input/useVoicePanel` and `voice-input/useVoiceMoveInput`: the
 *   voice session `useMoveInput` runs.
 * - `move-input/input-dock-mode`, `move-input/use-dock-voice-fallback` and
 *   `move-input/MoveInputDock`: the dock's internals, and the dock's own
 *   module path. A screen imports the dock through the directory's index so
 *   that the index stays the one public surface.
 *
 * Code under `src/features/` is not covered: the move-input module itself
 * and the help / practice parts are where these pieces legitimately meet.
 * The patterns are regexes on the import path's tail, so a relative path of
 * any depth (`../../../../features/move-input/MoveInputDock`) is caught.
 *
 * The rule is `ban/move-input` (see `ban-plugin.js` for why each ban has its
 * own rule name). It must be active in both configs that lint the app:
 * `apps/mobile/eslint.config.mjs` (editor / `pnpm lint`, cwd = the package)
 * and the repo-root `eslint.config.mjs` (lint-staged pre-commit, cwd = root).
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/mobile/'` in the root config).
 */
export function moveInputBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/app/**/*.{ts,tsx}`],
      plugins: banPlugins,
      rules: {
        "ban/move-input": [
          "error",
          {
            patterns: [
              {
                // The ai-game components index re-exports ButtonInput beside
                // parts screens do use (ChessBoard, MoveHistory, ...), so only
                // these names are banned from it.
                regex: "(^|/)ai-game/components$",
                importNames: ["ButtonInput", "ButtonInputHandle"],
                message: MESSAGE,
              },
              {
                regex: "(^|/)ai-game/components/ButtonInput$",
                message: MESSAGE,
              },
              {
                regex: "(^|/)voice-input/(useVoicePanel|useVoiceMoveInput)$",
                message: MESSAGE,
              },
              {
                regex:
                  "(^|/)move-input/(input-dock-mode|use-dock-voice-fallback|MoveInputDock)$",
                message: MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
}
