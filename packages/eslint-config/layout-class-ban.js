import { banPlugins } from "./ban-plugin.js";

const MESSAGE =
  "A feature's screen does not read the window's layout class. Hand what the screen holds to the shared part that arranges it for the class: `CollectionGrid` or `ListSection`'s `collection` for a list of items, `SessionPanes` for a board and its controls. A screen that reads the class grows its own `if (regular)`, and screens of one kind stop changing together.";

/**
 * Lint-ban on reading the layout class (`useLayoutClass`, `layoutClassFor`
 * and the arrangements derived from it in `src/layout/`) from apps/mobile
 * code outside the shared parts.
 *
 * The class says whether the window has room for a second column. It is
 * read where an arrangement is decided once for every screen of a kind: the
 * parts in `src/components/` (how many columns a collection has, how a
 * practice session is framed) and `src/layout/` itself. A feature's screen
 * that could read it would branch on it (`if (regular)`), each screen its
 * own way, which is what keeping the window's size from feature code
 * (`window-size-ban.js`) exists to prevent; the class is that size reduced
 * to one word, so it gets the same treatment.
 *
 * Tests are exempt: they exercise the functions directly.
 *
 * The rule is `ban/layout-class` (see `ban-plugin.js` for why each ban has
 * its own rule name). It must be active in both configs that lint the app:
 * `apps/mobile/eslint.config.mjs` and the repo-root `eslint.config.mjs`.
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/mobile/'` in the root config).
 */
export function layoutClassBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      ignores: [
        `${prefix}src/layout/**`,
        `${prefix}src/components/**`,
        `${prefix}src/**/*.test.{ts,tsx}`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/layout-class": [
          "error",
          {
            patterns: [
              {
                // Any relative path that ends in the layout directory or a
                // module inside it: `../layout`, `../../layout/layout-class`.
                regex: "(^|/)layout(/[^/]+)?$",
                importNames: [
                  "useLayoutClass",
                  "layoutClassFor",
                  "useSessionArrangement",
                  "sessionArrangementFor",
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
