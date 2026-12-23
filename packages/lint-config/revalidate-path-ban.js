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
 * `oxlint-disable-next-line ban/revalidate-path -- <reason>`.
 *
 * @param {string} prefix - the package the ban covers, as the start of its
 *   globs, which Oxlint resolves from the repo root: `'apps/web/'`.
 */
export function revalidatePathBan(prefix) {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      rules: {
        "ban/revalidate-path": [
          "error",
          {
            paths: [
              {
                name: "next/cache",
                importNames: ["revalidatePath"],
                message:
                  "revalidatePath purges nothing on this app's dynamic routes, and on its SSG/ISR routes under /[locale] the cache tags already reach the Full Route Cache entry, but it still re-renders the current page into the Server Action response. Before using it, check: (1) is the target page actually cached (SSG/ISR)? (2) does the calling component already router.refresh()/push() or own the state? revalidateTag pays the same re-render cost, so switching to it is no way around this. If genuinely needed, oxlint-disable this line with a reason naming the consumer that depends on it.",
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
      rules: {
        "ban/revalidate-path": "off",
      },
    },
  ];
}
