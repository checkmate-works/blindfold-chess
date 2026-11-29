import { LICENSED_PACKAGES, LICENSE_TEXTS } from "./generated/packages";
import { packageKey, type LicensedPackage } from "./types";

/**
 * The chess engine the AI game runs, shown first and on its own as the web's
 * licenses page does: it is the one GPL component, and the GPL asks that its
 * source be pointed to.
 */
export const ENGINE_PACKAGE_NAME = "stockfish";

export function findEnginePackage(): LicensedPackage | undefined {
  return LICENSED_PACKAGES.find((p) => p.name === ENGINE_PACKAGE_NAME);
}

/** Every other package, in name order, filtered by a search over the name. */
export function libraryPackages(query: string): readonly LicensedPackage[] {
  const q = query.trim().toLowerCase();
  return LICENSED_PACKAGES.filter(
    (p) =>
      p.name !== ENGINE_PACKAGE_NAME &&
      (q === "" || p.name.toLowerCase().includes(q)),
  );
}

export function findPackage(key: string): LicensedPackage | undefined {
  return LICENSED_PACKAGES.find((p) => packageKey(p) === key);
}

export function licenseTextOf(pkg: LicensedPackage): string | null {
  return pkg.textIndex === null ? null : (LICENSE_TEXTS[pkg.textIndex] ?? null);
}
