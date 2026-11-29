import { createHash } from "crypto";
import { existsSync, readFileSync, realpathSync } from "fs";
import { dirname, join } from "path";

type PackageJson = {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

/** Node's lookup: the nearest `node_modules/<name>` from `fromDir` upwards. */
export function findPackageDir(name: string, fromDir: string): string | null {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) {
      return realpathSync(candidate);
    }
    if (dirname(dir) === dir) return null;
  }
}

/**
 * Every package an app can ship, as sorted "name@version" strings: its
 * `dependencies` (and `extraRoots`), followed through each package's own
 * `dependencies` and `optionalDependencies`, the workspace's packages
 * included so their dependencies are reached.
 *
 * This is wider than what a bundle holds (it takes in server-only and
 * build-time packages too), and that is the point: the bundle can only
 * change the packages it draws from when this set changes, so this is the
 * cheap thing to compare, while the bundle needs a build to read.
 */
export function dependencyClosure(
  appDir: string,
  extraRoots: readonly string[] = [],
): string[] {
  const app = JSON.parse(
    readFileSync(join(appDir, "package.json"), "utf8"),
  ) as PackageJson;
  const keys = new Set<string>();
  const visited = new Set<string>();
  const visit = (name: string, fromDir: string) => {
    const dir = findPackageDir(name, fromDir);
    if (!dir || visited.has(dir)) return;
    visited.add(dir);
    const pkg = JSON.parse(
      readFileSync(join(dir, "package.json"), "utf8"),
    ) as PackageJson;
    keys.add(`${pkg.name}@${pkg.version}`);
    for (const dep of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
    })) {
      visit(dep, dir);
    }
  };
  for (const dep of [...Object.keys(app.dependencies ?? {}), ...extraRoots]) {
    visit(dep, appDir);
  }
  return [...keys].sort();
}

/**
 * A short hash of `dependencyClosure`, stored beside a generated notice
 * list so a test can tell, without a build, that the dependencies the list
 * was generated from have since changed.
 */
export function dependencyFingerprint(
  appDir: string,
  extraRoots: readonly string[] = [],
): string {
  return createHash("sha256")
    .update(dependencyClosure(appDir, extraRoots).join("\n"))
    .digest("hex")
    .slice(0, 16);
}
