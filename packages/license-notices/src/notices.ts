import { readFileSync, readdirSync } from "fs";
import { basename, join } from "path";

import type { BundledPackageDir } from "./source-maps";

type PackageJson = {
  name: string;
  version?: string;
  license?: string | { type?: string };
  licenses?: { type?: string }[];
  repository?: string | { url?: string };
  homepage?: string;
};

/** One package as the licenses screens list it, before its text is pooled. */
export type CollectedPackage = {
  name: string;
  version: string;
  /** The SPDX expression its package.json states, e.g. "MIT". */
  license: string;
  /** Its repository or homepage, as an https URL. */
  url: string | null;
  /**
   * The package that ships this one as a vendored copy, as "name@version",
   * the way Next.js carries React DOM; null for a package installed on its
   * own. A vendored copy often states no version, and then `version` is its
   * host's.
   */
  bundledIn: string | null;
  text: string | null;
};

/** A collected package with its licence text replaced by a pool index. */
export type NoticedPackage = Omit<CollectedPackage, "text"> & {
  /** Its licence file's place in `texts`; null when it ships none. */
  textIndex: number | null;
};

export type Notices = {
  packages: NoticedPackage[];
  texts: string[];
};

function readPackageJson(dir: string): PackageJson {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
}

/**
 * The licence a text is, recognised by the sentence each one is built on,
 * for a package whose package.json names none. Vendored copies are the
 * usual case: Next.js's copy of React DOM carries React's MIT LICENSE file
 * but a package.json of only a name and entry points.
 */
const LICENSE_SENTENCES: readonly [RegExp, string][] = [
  [/Permission is hereby granted, free of charge/, "MIT"],
  [/Apache License\s+Version 2\.0/, "Apache-2.0"],
  [/Permission to use, copy, modify, and\/or distribute/, "ISC"],
];

function licenseOf(pkg: PackageJson, text: string | null): string {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  const types = (pkg.licenses ?? []).map((l) => l.type).filter(Boolean);
  if (types.length > 0) return types.join(" OR ");
  const recognised = LICENSE_SENTENCES.find(([re]) => text && re.test(text));
  return recognised?.[1] ?? "UNKNOWN";
}

/** The repository or homepage as an https URL, for a row to open. */
export function urlOf(pkg: Pick<PackageJson, "repository" | "homepage">) {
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
  const file = readdirSync(dir)
    .sort()
    .find((f) => /^(licen[cs]e|copying)/i.test(f));
  return file ? readFileSync(join(dir, file), "utf8").trim() : null;
}

/**
 * Licences a package states too loosely to show, by package name: the
 * `stockfish` package says only "GPL", while its COPYING file is the GPL v3.
 */
export type LicenseOverrides = Readonly<Record<string, string>>;

/**
 * A package as the screens list it. A vendored copy is named by its
 * directory (`react-dom`) rather than its package.json, whose name is often
 * the host's alias for it (`react-dom-builtin`).
 */
export function describePackage(
  { dir, host }: BundledPackageDir,
  overrides: LicenseOverrides = {},
): CollectedPackage {
  const pkg = readPackageJson(dir);
  const hostPkg = host === null ? null : readPackageJson(host);
  const name = hostPkg === null ? pkg.name : basename(dir);
  const text = licenseTextOf(dir);
  return {
    name,
    version: pkg.version ?? hostPkg?.version ?? "0.0.0",
    license: overrides[name] ?? licenseOf(pkg, text),
    url: urlOf(pkg) ?? (hostPkg === null ? null : urlOf(hostPkg)),
    bundledIn: hostPkg === null ? null : `${hostPkg.name}@${hostPkg.version}`,
    text,
  };
}

/**
 * The packages in name order with each licence text stored once: many
 * packages ship the same file word for word (the same MIT notice from one
 * author), so a package points into `texts` by index rather than repeating
 * it.
 */
export function poolLicenseTexts(collected: readonly CollectedPackage[]) {
  const sorted = [...collected].sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.version.localeCompare(b.version) ||
      (a.bundledIn ?? "").localeCompare(b.bundledIn ?? ""),
  );
  const texts: string[] = [];
  const indexOfText = new Map<string, number>();
  const packages = sorted.map(({ text, ...rest }): NoticedPackage => {
    if (text === null) return { ...rest, textIndex: null };
    let textIndex = indexOfText.get(text);
    if (textIndex === undefined) {
      textIndex = texts.length;
      indexOfText.set(text, textIndex);
      texts.push(text);
    }
    return { ...rest, textIndex };
  });
  return { packages, texts } satisfies Notices;
}

/** Package names this workspace publishes to itself; never listed. */
export const WORKSPACE_SCOPE = "@blindfold-chess/";

/**
 * The notices for the bundled package directories: workspace packages
 * dropped, the same name@version credited once, texts pooled.
 */
export function collectNotices(
  dirs: readonly BundledPackageDir[],
  overrides: LicenseOverrides = {},
): Notices {
  const byKey = new Map<string, CollectedPackage>();
  for (const d of dirs) {
    const pkg = describePackage(d, overrides);
    if (pkg.name.startsWith(WORKSPACE_SCOPE)) continue;
    const key = `${pkg.name}@${pkg.version}@${pkg.bundledIn ?? ""}`;
    if (!byKey.has(key)) byKey.set(key, pkg);
  }
  return poolLicenseTexts([...byKey.values()]);
}
