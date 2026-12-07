import { banPlugins } from "./ban-plugin.js";

/**
 * Lint-ban on importing `revalidatePath` from `next/cache` in apps/web.
 *
 * The app's dynamic routes (auth, user content, feeds) have no Full Route
 * Cache entry to purge. Its SSG/ISR routes under `[locale]/` (content pages,
 * learn, dojo, practice tops, articles) refresh on their ISR interval, and
 * content that must surface sooner is tag-driven: an announcement mutation
 * invalidates the `announcements` tag, which marks the affected pages stale.
 * So a mutation almost never needs revalidatePath — yet inside a Server
 * Action it still re-renders the current page into the action response
 * (256 KB measured on the home feed) and wipes the client Router Cache. The
 * measurement and its history are in the `@design` TSDoc of
 * `apps/web/src/lib/db/like-actions.ts`;
 * `apps/web/src/app/admin/articles/_lib/revalidate-public.ts` predates the
 * tags and covers the immediate purge for article slugs.
 *
 * `revalidateTag` stays allowed, because it is the right tool for an
 * `unstable_cache` tag, but inside a Server Action it pays the same
 * re-render cost. Do not switch to it just to get past this rule.
 *
 * The rule is `ban/revalidate-path` (see `ban-plugin.js` for why each ban has
 * its own rule name); a deliberate use is lifted with
 * `eslint-disable-next-line ban/revalidate-path -- <reason>`.
 *
 * Defined once here because the rule must be active in BOTH configs that lint
 * apps/web files: `apps/web/eslint.config.mjs` (editor / `pnpm lint`, cwd
 * apps/web) and the repo-root `eslint.config.mjs` (lint-staged pre-commit,
 * cwd root — ESLint 9 resolves the config from the cwd). If the root config
 * lacked the rule, `eslint --fix` on commit would strip the reason-annotated
 * `eslint-disable` comments as unused directives.
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above apps/web (pass `'apps/web/'` in the root config).
 */
export function revalidatePathBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      plugins: banPlugins,
      rules: {
        "ban/revalidate-path": [
          "error",
          {
            paths: [
              {
                name: "next/cache",
                importNames: ["revalidatePath"],
                message:
                  "revalidatePath purges nothing on this app's dynamic routes, and on its SSG/ISR routes under /[locale] the cache tags already reach the Full Route Cache entry, but it still re-renders the current page into the Server Action response. Before using it, check: (1) is the target page actually cached (SSG/ISR)? (2) does the calling component already router.refresh()/push() or own the state? revalidateTag pays the same re-render cost, so switching to it is no way around this. If genuinely needed, eslint-disable this line with a reason naming the consumer that depends on it.",
              },
            ],
          },
        ],
      },
    },
    {
      // Tests import the mocked revalidatePath to assert it is (not) called.
      // This turns off only this ban: the chess.js ban stays on in tests.
      files: [
        `${prefix}src/**/*.test.{ts,tsx}`,
        `${prefix}src/**/__tests__/**`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/revalidate-path": "off",
      },
    },
  ];
}
