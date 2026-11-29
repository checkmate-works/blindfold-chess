/** One package of the client bundle, from `scripts/bundle-licenses.ts`. */
export type BundledPackage = {
  name: string;
  version: string;
  /** The SPDX expression its package.json states, e.g. "MIT". */
  license: string;
  /** Its repository or homepage, as an https URL. */
  url: string | null;
  /**
   * The package that ships this one as a vendored copy, as "name@version"
   * (Next.js carries its own React DOM); null for a package installed on
   * its own. A vendored copy's `version` is its host's when it states none.
   */
  bundledIn: string | null;
};
