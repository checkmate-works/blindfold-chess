import type { NoticedPackage } from "@blindfold-chess/license-notices";

/** One open-source package the app ships, from `scripts/bundle-licenses.ts`. */
export type LicensedPackage = NoticedPackage;

/** The key a package's detail screen is opened by: "name@version". */
export function packageKey(pkg: Pick<LicensedPackage, "name" | "version">) {
  return `${pkg.name}@${pkg.version}`;
}
