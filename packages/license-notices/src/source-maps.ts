import { existsSync, readFileSync, readdirSync, realpathSync } from "fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "path";

/**
 * A source map's `sources` as both bundlers write them: a flat `sources`
 * array (Metro, Turbopack chunks) or an index map whose `sections` each
 * carry their own map.
 */
type SourceMap = {
  sources?: (string | null)[];
  sections?: { map: SourceMap }[];
};

function sourcesOf(map: SourceMap): string[] {
  const own = (map.sources ?? []).filter((s): s is string => s !== null);
  return [...own, ...(map.sections ?? []).flatMap((s) => sourcesOf(s.map))];
}

/** Every `*.map` file under `dir`, recursively, in a stable order. */
export function findSourceMaps(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".map")) found.push(path);
    }
  };
  walk(dir);
  return found.sort();
}

/**
 * The source as a path on disk. Bundlers write sources relative to the root
 * they were run from, behind a scheme of their own: Turbopack as
 * `turbopack:///[project]/node_modules/...`, Metro as `/node_modules/...`
 * (a leading slash that means the server root, not the filesystem root).
 * A source already absolute and inside `projectRoot` is kept as it is.
 */
function toProjectPath(source: string, projectRoot: string): string {
  if (isAbsolute(source) && source.startsWith(projectRoot + sep)) return source;
  const stripped = source
    .replace(/^[a-z-]+:\/\/\/?/i, "")
    .replace(/^\[project\]\//, "")
    .replace(/^(\.?\/)+/, "");
  return resolve(projectRoot, stripped);
}

/**
 * The package a pnpm store directory holds, from the directory's name:
 * `@supabase+auth-js@2.110.8` holds `@supabase/auth-js`, and
 * `expo@58.0.26_@babel+core@7.29.7_...` holds `expo` (the part after the
 * version names the peers it was resolved against).
 */
export function packageNameOfPnpmId(id: string): string | null {
  const at = id.indexOf("@", id.startsWith("@") ? 1 : 0);
  if (at <= 0) return null;
  const name = id.slice(0, at);
  return name.startsWith("@") ? name.replace("+", "/") : name;
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function hasLicenseFile(dir: string): boolean {
  try {
    return readdirSync(dir).some((f) => /^(licen[cs]e|copying)/i.test(f));
  } catch {
    return false;
  }
}

/**
 * The installed package a bundled source file came from, as its directory.
 *
 * The package is read from the first `node_modules/` in the path, not the
 * last. A package's own build often leaves its source map pointing at the
 * files it was compiled from, so the path can run on past the package into
 * names that never existed on disk (`@formatjs/fast-memoize/../index.ts`
 * resolves to `@formatjs/index.ts`), or into a copy it inlined while it was
 * built (`@supabase/supabase-js/node_modules/.pnpm/tslib@...`). Either way,
 * the code shipped is the outer package's own files, so that is the package
 * it is credited to.
 *
 * The one step inward taken is into a directory the package vendors as a
 * package of its own: one between the file and the package root that has a
 * package.json with a name and its own licence file, the way Next.js ships
 * React DOM under `next/dist/compiled/react-dom`. That copy is someone
 * else's code under its own licence, and is listed apart from its host.
 *
 * Returns null for sources outside node_modules: the app's own code, the
 * workspace's packages, and bundler-generated modules (`\0polyfill:...`).
 */
export function packageDirOfSource(
  source: string,
  projectRoot: string,
): { dir: string; host: string | null } | null {
  if (source.startsWith("\0")) return null;
  const path = toProjectPath(source, projectRoot);
  const parts = path.split(sep);
  const first = parts.indexOf("node_modules");
  if (first < 0) return null;

  let rootParts: string[];
  if (parts[first + 1] === ".pnpm") {
    const id = parts[first + 2];
    const name = id === undefined ? null : packageNameOfPnpmId(id);
    if (!name) return null;
    rootParts = [
      ...parts.slice(0, first + 3),
      "node_modules",
      ...name.split("/"),
    ];
  } else {
    const scoped = parts[first + 1]?.startsWith("@");
    rootParts = parts.slice(0, first + (scoped ? 3 : 2));
  }
  const root = rootParts.join(sep);
  if (!existsSync(join(root, "package.json"))) return null;

  for (let d = dirname(path); d.startsWith(root + sep); d = dirname(d)) {
    const pkg = readJson(join(d, "package.json"));
    if (typeof pkg?.name === "string" && hasLicenseFile(d)) {
      return { dir: realpathSync(d), host: realpathSync(root) };
    }
  }
  return { dir: realpathSync(root), host: null };
}

export type BundledPackageDir = {
  dir: string;
  /** The package that vendors this one, when it is a vendored copy. */
  host: string | null;
};

/**
 * The installed packages the given source maps' bundles were built from,
 * each once, in a stable order.
 */
export function packageDirsOfSourceMaps(
  mapFiles: readonly string[],
  projectRoot: string,
): BundledPackageDir[] {
  const byDir = new Map<string, BundledPackageDir>();
  for (const file of mapFiles) {
    const map = JSON.parse(readFileSync(file, "utf8")) as SourceMap;
    for (const source of new Set(sourcesOf(map))) {
      const found = packageDirOfSource(source, projectRoot);
      if (found && !byDir.has(found.dir)) byDir.set(found.dir, found);
    }
  }
  return [...byDir.values()].sort((a, b) =>
    relative(projectRoot, a.dir).localeCompare(relative(projectRoot, b.dir)),
  );
}
