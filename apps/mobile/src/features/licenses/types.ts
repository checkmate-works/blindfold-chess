/** One open-source package the app ships, from `scripts/bundle-licenses.ts`. */
export type LicensedPackage = {
  name: string;
  version: string;
  /** The SPDX expression its package.json states, e.g. "MIT". */
  license: string;
  /** Its repository or homepage, as an https URL. */
  url: string | null;
  /**
   * The package that ships this one as a vendored copy, as "name@version";
   * null for a package installed on its own, which is every package the app
   * bundles today.
   */
  bundledIn: string | null;
  /** Its licence file's place in `LICENSE_TEXTS`; null when it ships none. */
  textIndex: number | null;
};

/** The key a package's detail screen is opened by: "name@version". */
export function packageKey(pkg: Pick<LicensedPackage, "name" | "version">) {
  return `${pkg.name}@${pkg.version}`;
}
