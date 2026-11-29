/**
 * What `scripts/bundle-licenses.ts` adds to the packages it reads from the
 * bundle, kept apart from the script so `catalog.test.ts` checks the
 * generated list against the same roots.
 */

/**
 * Shipped though no module of it is bundled: Stockfish's engine files are
 * copied in as assets and run inside a WebView (`scripts/copy-stockfish.ts`),
 * so the source maps never mention it.
 */
export const EXTRA_PACKAGES: readonly string[] = ["stockfish"];

/**
 * Licences a package's own package.json states too loosely to show: the
 * stockfish package says only "GPL", while its COPYING file is the GPL v3.
 */
export const LICENSE_OVERRIDES: Readonly<Record<string, string>> = {
  stockfish: "GPL-3.0",
};
