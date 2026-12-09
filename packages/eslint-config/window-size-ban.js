import { banPlugins } from "./ban-plugin.js";

const MESSAGE =
  "Feature code does not read the window's size. Use the width a screen's content actually gets: useContentWidth / useContentSize / useFontScale from src/layout, useMeasuredWidth for a view's own laid-out width, and useSheetWidth inside a BottomSheet. On a tablet, in split screen or in an iPad window the window's width is not the width of the screen's content, and a screen that branches on it (`if (width >= ...)`) lays out for the wrong size; without the window's size there is nothing to branch on.";

/**
 * Lint-ban on reading the window's size from apps/mobile feature code:
 * importing `useWindowDimensions` or `Dimensions` from `react-native`.
 *
 * The window's size is not the size of a screen's content. On a tablet the
 * content is capped at a readable column narrower than the window; in split
 * screen, Slide Over and a resizable iPad window the window itself changes
 * size while the device stays the same. A screen that reads the window and
 * branches on it (`if (width >= 768)`, an `isTablet` flag) lays out for a
 * size it does not have, and every screen grows its own copy of the branch.
 * Taking the window's size away from feature code removes the thing to
 * branch on: a screen sizes itself from its content column
 * (`useContentWidth`, `useContentSize`), its own laid-out width
 * (`useMeasuredWidth`) or, inside a sheet, the sheet's width
 * (`useSheetWidth`). An `isTablet` check handed out instead was rejected:
 * it is wrong in an iPad window and in split screen, and it invites the
 * per-screen branching this ban exists to prevent.
 *
 * Three places are exempt, each because the window is genuinely what it
 * needs:
 *
 * - `src/layout/` is the one entry point: its hooks read the window and turn
 *   it into the content column's size and the font scale, so the window is
 *   read once and every screen agrees on the column.
 * - `src/components/BottomSheet.tsx` caps a tall sheet's height at a share
 *   of the window's height (a sheet rises over the window, not over a
 *   column), and until the sheet has been laid out and reported its own
 *   width it stands in the window's width for it. It also compares that
 *   reported width with the window's, to discard a width the window cannot
 *   hold and to tell whether the OS centred the sheet (a regular-width iPad
 *   window) or laid it along the bottom.
 * - `src/features/help/spotlight/SpotlightProvider.tsx` draws its scrim over
 *   the whole window, works out from the window's height how much of the
 *   window a sheet covers so the target can be lifted above it, and measures
 *   the hole again when the window's size changes.
 *
 * Tests are exempt too: they mock `react-native` and supply the window's
 * size to drive the hooks above, which is how a narrow phone and a wide
 * tablet are both exercised.
 *
 * The rule is `ban/window-size` (see `ban-plugin.js` for why each ban has its
 * own rule name). It must be active in both configs that lint the app:
 * `apps/mobile/eslint.config.mjs` (editor / `pnpm lint`, cwd = the package)
 * and the repo-root `eslint.config.mjs` (lint-staged pre-commit, cwd = root).
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/mobile/'` in the root config).
 */
export function windowSizeBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      ignores: [
        `${prefix}src/layout/**`,
        `${prefix}src/components/BottomSheet.tsx`,
        `${prefix}src/features/help/spotlight/SpotlightProvider.tsx`,
        `${prefix}src/**/*.test.{ts,tsx}`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/window-size": [
          "error",
          {
            paths: [
              {
                name: "react-native",
                importNames: ["useWindowDimensions", "Dimensions"],
                message: MESSAGE,
              },
            ],
            patterns: [
              {
                group: [
                  "react-native/Libraries/Utilities/Dimensions",
                  "react-native/Libraries/Utilities/useWindowDimensions",
                ],
                message: MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
}
