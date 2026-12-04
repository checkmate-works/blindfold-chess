/**
 * Identity translator: every lookup returns its own key, and `t.has()` reports
 * every key as known — so a component that checks `has()` before translating
 * an error code renders the code itself, which is what the tests assert on.
 *
 * Opt in with a bare `vi.mock('@/i18n/use-safe-translations')` — vitest picks
 * this file up automatically. 35 test files had spelled the same three-line
 * factory out instead, and it cannot be shared as a plain helper because
 * `vi.mock` factories are hoisted above imports.
 *
 * Tests that need real copy — asserting on interpolated values, or on
 * `t.has()` deciding which keys exist — pass their own factory instead. This
 * is deliberately NOT installed globally in `vitest.setup.ts`: a test that
 * renders real translations should keep doing so unless it says otherwise.
 *
 * Mock this module, not `next-intl`. `IntlAvailableContext` defaults to
 * `false` and nothing under jsdom mounts the provider that flips it, so the
 * real wrapper always takes its fallback branch and never reaches next-intl:
 * a `vi.mock('next-intl')` does not intercept a component that uses it, and
 * the component renders the fallback's dotted `namespace.key` instead of the
 * bare key. For the locale, `useSafeLocale` likewise returns whatever the
 * jsdom URL's first path segment yields. A `next-intl` mock is still needed
 * for what the wrappers do not cover, such as `useFormatter`.
 */
export const useSafeTranslations = () => Object.assign((key: string) => key, { has: () => true });
