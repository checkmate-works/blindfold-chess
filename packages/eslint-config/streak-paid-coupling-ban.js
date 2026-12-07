import { banPlugins } from "./ban-plugin.js";

/**
 * Lint-ban on the streak modules importing anything that knows what a member
 * paid for or was granted: billing, user grants and their benefit types, and
 * the ad-free decision.
 *
 * The streak (連続練習日数) must never be something money can protect or
 * restore: no paid "streak freeze", no grant that repairs a broken run, no
 * benefit that changes how days are counted. A rest day, if one is ever
 * added, is a rule every member gets alike. The counting itself lives in
 * `@blindfold-chess/features/streak`, whose only inputs are the practice days
 * and today; this ban keeps the web app's streak code from reaching for an
 * entitlement to pass in. `user_grants` is the easiest way round it, since a
 * new benefit type there is one line in `BENEFIT_TYPES`; importing that list,
 * or the grant helpers, from a streak module is exactly what this refuses.
 *
 * The rule is `ban/streak-paid-coupling` (see `ban-plugin.js` for why each ban
 * has its own rule name). Tests are covered too: a test that needs a
 * subscription to exercise the streak is testing a coupling that must not
 * exist.
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/web/'` in the root config).
 */
export function streakPaidCouplingBan(prefix = "") {
  return [
    {
      // The lib, the screens and actions named for the streak, and the routes
      // under a `streak*` segment (the mobile API and the reminder job).
      files: [
        `${prefix}src/lib/streak/**/*.{ts,tsx}`,
        `${prefix}src/app/**/*Streak*.{ts,tsx}`,
        `${prefix}src/app/**/streak*/**/*.{ts,tsx}`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/streak-paid-coupling": [
          "error",
          {
            patterns: [
              {
                group: [
                  "@/lib/billing",
                  "@/lib/billing/*",
                  "@/lib/users/user-grants",
                  "@/lib/db/data/grant-types",
                  "@/lib/ads/*",
                  "stripe",
                ],
                message:
                  "The streak never depends on what a member paid for or was granted: no paid or granted way to keep, repair or change a streak. Count from the practice days only; a rest day, if ever added, is a rule every member gets alike (see streak-paid-coupling-ban.js).",
              },
            ],
          },
        ],
      },
    },
  ];
}
