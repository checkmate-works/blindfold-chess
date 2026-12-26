/**
 * The `@/app/[locale]/_components` barrel reduced to the plain elements that
 * its headings and panels stand for.
 *
 * Opt in with a bare `vi.mock('@/app/[locale]/_components')`. Vitest matches a
 * manual mock to its module by file name including the extension, so this has
 * to be `index.ts` to shadow `../index.ts`; the stubs need JSX and live in
 * `./stubs.tsx`. The real barrel also loads components that reach for the
 * server or the router, which a test of one form or list is not asking about.
 */
export * from './stubs';
