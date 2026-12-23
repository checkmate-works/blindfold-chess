/**
 * `next-intl/server`'s `getTranslations`, stubbed to echo the key back.
 *
 * Opt in with a bare `vi.mock('next-intl/server')`.
 *
 * The server-side twin of `__mocks__/next-intl.ts`: a test that renders a
 * server component or builds its metadata only to assert on behaviour still
 * has to get past the translator, and six files wrote this same one-line
 * factory.
 *
 * Tests whose subject is the copy keep their own factory: one that prefixes
 * the namespace, formats the values or answers `raw` says what the component
 * under test is expected to ask for.
 */
export const getTranslations = async () => (key: string) => key;
