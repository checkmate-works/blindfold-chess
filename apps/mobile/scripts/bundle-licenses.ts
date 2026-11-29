/**
 * Writes the open-source packages the app ships, with each one's licence
 * text, into `src/features/licenses/generated/packages.ts` for the licenses
 * screen.
 *
 * The list is the app's production dependency graph: `dependencies` of this
 * package.json, followed through every package's own `dependencies` and
 * `optionalDependencies` (the workspace packages are walked through but not
 * listed, since they are this project's own code). `stockfish` is added by
 * hand: it is a devDependency because only its engine files are copied into
 * the bundle (`scripts/copy-stockfish.ts`), not its JavaScript. The walk
 * follows the npm graph, so it also takes in what Expo's packages depend on
 * to build (Babel, Metro); the list errs towards too many rather than
 * missing a package the app does ship.
 *
 * Run from apps/mobile after a dependency change: `pnpm bundle-licenses`.
 * Generated, not edited by hand.
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from "fs";
import { mkdir, writeFile } from "fs/promises";
import { dirname, join, resolve } from "path";

type PackageJson = {
  name: string;
  version: string;
  license?: string | { type?: string };
  licenses?: { type?: string }[];
  repository?: string | { url?: string };
  homepage?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

type CollectedPackage = {
  name: string;
  version: string;
  license: string;
  url: string | null;
  text: string | null;
};

/** Bundled though not a production dependency; see the file comment. */
const EXTRA_PACKAGES = ["stockfish"];

/**
 * Licences a package's own package.json states too loosely to show: the
 * stockfish package says only "GPL", while its COPYING file is the GPL v3.
 */
const LICENSE_OVERRIDES: Record<string, string> = {
  stockfish: "GPL-3.0",
};

const WORKSPACE_SCOPE = "@blindfold-chess/";

function readPackageJson(dir: string): PackageJson {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
}

/** Node's lookup: the nearest `node_modules/<name>` from `fromDir` upwards. */
function findPackageDir(name: string, fromDir: string): string | null {
  let dir = fromDir;
  for (;;) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) {
      return realpathSync(candidate);
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function licenseOf(pkg: PackageJson): string {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  const types = (pkg.licenses ?? []).map((l) => l.type).filter(Boolean);
  return types.length > 0 ? types.join(" OR ") : "UNKNOWN";
}

/** The repository or homepage as an https URL, for the row to open. */
function urlOf(pkg: PackageJson): string | null {
  const repo =
    typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  const raw = repo ?? pkg.homepage;
  if (!raw) return null;
  const github = raw.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/);
  if (github) return `https://github.com/${github[1]}`;
  const url = raw
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^ssh:\/\/git@/, "https://")
    .replace(/^git@([^:]+):/, "https://$1/")
    .replace(/\.git(#.*)?$/, "");
  return url.startsWith("https://") ? url : null;
}

/** The package's LICENSE / LICENCE / COPYING file, if it ships one. */
function licenseTextOf(dir: string): string | null {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  return file ? readFileSync(join(dir, file), "utf8").trim() : null;
}

function main() {
  const appDir = resolve(".");
  const app = readPackageJson(appDir);
  const seen = new Map<string, CollectedPackage>();
  const visitedDirs = new Set<string>();

  const visit = (name: string, fromDir: string) => {
    const dir = findPackageDir(name, fromDir);
    if (!dir || visitedDirs.has(dir)) return;
    visitedDirs.add(dir);
    const pkg = readPackageJson(dir);
    if (!pkg.name.startsWith(WORKSPACE_SCOPE)) {
      const key = `${pkg.name}@${pkg.version}`;
      seen.set(key, {
        name: pkg.name,
        version: pkg.version,
        license: LICENSE_OVERRIDES[pkg.name] ?? licenseOf(pkg),
        url: urlOf(pkg),
        text: licenseTextOf(dir),
      });
    }
    for (const dep of Object.keys({
      ...pkg.dependencies,
      ...pkg.optionalDependencies,
    })) {
      visit(dep, dir);
    }
  };

  for (const dep of [
    ...Object.keys(app.dependencies ?? {}),
    ...EXTRA_PACKAGES,
  ]) {
    visit(dep, appDir);
  }

  return [...seen.values()].sort(
    (a, b) =>
      a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
}

/**
 * Writes the list with each licence text stored once: many packages ship
 * the same file word for word (the same MIT notice from one author), so a
 * package points into `LICENSE_TEXTS` by index rather than repeating it.
 */
async function write(collected: CollectedPackage[]) {
  const texts: string[] = [];
  const indexOfText = new Map<string, number>();
  const packages = collected.map(({ text, ...rest }) => {
    let textIndex: number | null = null;
    if (text !== null) {
      textIndex = indexOfText.get(text) ?? texts.length;
      if (textIndex === texts.length) {
        indexOfText.set(text, textIndex);
        texts.push(text);
      }
    }
    return { ...rest, textIndex };
  });
  const outDir = resolve("src/features/licenses/generated");
  await mkdir(outDir, { recursive: true });
  await writeFile(
    join(outDir, "packages.ts"),
    "// Generated by scripts/bundle-licenses.ts. Do not edit.\n" +
      `import type { LicensedPackage } from "../types";\n\n` +
      `export const LICENSED_PACKAGES: readonly LicensedPackage[] = ${JSON.stringify(packages, null, 2)};\n\n` +
      `export const LICENSE_TEXTS: readonly string[] = ${JSON.stringify(texts, null, 2)};\n`,
  );
  const withoutText = packages.filter((p) => p.textIndex === null).length;
  console.log(
    `${packages.length} packages, ${texts.length} distinct licence texts (${withoutText} packages without a licence file)`,
  );
}

void write(main());
