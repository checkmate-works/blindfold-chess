const MESSAGE =
  "Opening a link goes through apps/mobile/src/lib/web-pages.ts: openWebPage for a web app page, openExternalUrl for another site. Linking.openURL rejects when the system will not open the link, and that module is where the refusal becomes an alert the player can act on instead of a tap that does nothing.";

/**
 * Lint-ban on React Native's `Linking` from anywhere in apps/mobile but
 * `src/lib/web-pages.ts`.
 *
 * `Linking.openURL` returns a promise that rejects when iOS or Android
 * refuses to open the link (no app takes it: the default browser restricted
 * or removed, no activity for the intent). A caller that drops it with
 * `void` leaves the player's tap doing nothing visible and sends the
 * rejection to Sentry as an unhandled error. `openExternalUrl` in that
 * module handles the refusal once, for every link; this ban keeps a new
 * call site from going around it.
 *
 * Only the `react-native` export is banned. `expo-linking` stays allowed:
 * the app uses it for `createURL` (the OAuth redirect), and a ban on its
 * `openURL` by import name would also flag those namespace imports.
 *
 * The rule is `ban/direct-linking` (see `ban-plugin.js` for why each ban has
 * its own rule name).
 *
 * Test files are covered, except the module's own test, which mocks
 * `Linking` to check how the module handles a refusal.
 *
 * @param {string} prefix - the package the ban covers, as the start of its
 *   globs, which Oxlint resolves from the repo root: `'apps/mobile/'`.
 */
export function directLinkingBan(prefix) {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      excludeFiles: [
        `${prefix}src/lib/web-pages.ts`,
        `${prefix}src/lib/web-pages.test.ts`,
      ],
      rules: {
        "ban/direct-linking": [
          "error",
          {
            paths: [
              {
                name: "react-native",
                importNames: ["Linking"],
                message: MESSAGE,
              },
            ],
            patterns: [
              {
                group: ["react-native/Libraries/Linking/*"],
                message: MESSAGE,
              },
            ],
          },
        ],
      },
    },
  ];
}
