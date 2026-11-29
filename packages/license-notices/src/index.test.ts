import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  collectNotices,
  dependencyClosure,
  dependencyFingerprint,
  packageDirOfSource,
  packageDirsOfSourceMaps,
  packageNameOfPnpmId,
  urlOf,
} from "./index";

const MIT = "MIT License\n\nCopyright (c) Someone";

let root: string;

function write(path: string, content: string | object) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(
    full,
    typeof content === "string" ? content : JSON.stringify(content),
  );
}

/** A package in the pnpm store, as `node_modules/.pnpm/<id>/node_modules/<name>`. */
function storePackage(
  id: string,
  name: string,
  pkg: Record<string, unknown> = {},
  licenseText: string | null = MIT,
) {
  const dir = `node_modules/.pnpm/${id}/node_modules/${name}`;
  write(`${dir}/package.json`, { name, version: "1.0.0", ...pkg });
  write(`${dir}/index.js`, "");
  if (licenseText !== null) write(`${dir}/LICENSE`, licenseText);
  return join(root, dir);
}

beforeEach(() => {
  // The code under test returns real paths, and the temp directory can sit
  // behind a symlink (macOS's /var is /private/var), so compare against the
  // real path too.
  root = realpathSync(mkdtempSync(join(tmpdir(), "license-notices-")));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("packageNameOfPnpmId", () => {
  it("reads plain and scoped names, ignoring the peer suffix", () => {
    expect(packageNameOfPnpmId("react@19.3.1")).toBe("react");
    expect(packageNameOfPnpmId("@supabase+auth-js@2.110.8")).toBe(
      "@supabase/auth-js",
    );
    expect(
      packageNameOfPnpmId("expo@58.0.26_@babel+core@7.29.7_@expo+x@1.0.0"),
    ).toBe("expo");
    expect(packageNameOfPnpmId("no-version")).toBeNull();
  });
});

describe("packageDirOfSource", () => {
  it("resolves Turbopack's and Metro's root-relative sources", () => {
    const dir = storePackage("react@1.0.0", "react");
    const path = "node_modules/.pnpm/react@1.0.0/node_modules/react/index.js";
    expect(packageDirOfSource(`turbopack:///[project]/${path}`, root)).toEqual({
      dir,
      host: null,
    });
    expect(packageDirOfSource(`/${path}`, root)).toEqual({ dir, host: null });
    expect(packageDirOfSource(join(root, path), root)).toEqual({
      dir,
      host: null,
    });
  });

  it("credits a path that runs past the package to the package", () => {
    const dir = storePackage(
      "@formatjs+fast-memoize@1.0.0",
      "@formatjs/fast-memoize",
    );
    expect(
      packageDirOfSource(
        "/node_modules/.pnpm/@formatjs+fast-memoize@1.0.0/node_modules/@formatjs/index.ts",
        root,
      ),
    ).toEqual({ dir, host: null });
  });

  it("credits code a package inlined at its own build to that package", () => {
    const dir = storePackage(
      "@supabase+supabase-js@1.0.0",
      "@supabase/supabase-js",
    );
    expect(
      packageDirOfSource(
        "/node_modules/.pnpm/@supabase+supabase-js@1.0.0/node_modules/.pnpm/tslib@2.8.1/node_modules/tslib/tslib.es6.mjs",
        root,
      ),
    ).toEqual({ dir, host: null });
  });

  it("separates a vendored copy with its own licence from its host", () => {
    const host = storePackage("next@16.0.0", "next", { version: "16.0.0" });
    write(
      "node_modules/.pnpm/next@16.0.0/node_modules/next/dist/compiled/react-dom/package.json",
      { name: "react-dom-builtin" },
    );
    write(
      "node_modules/.pnpm/next@16.0.0/node_modules/next/dist/compiled/react-dom/LICENSE",
      MIT,
    );
    // A package.json that only sets the module type is not a package.
    write(
      "node_modules/.pnpm/next@16.0.0/node_modules/next/dist/esm/package.json",
      { type: "module" },
    );
    const base = "/node_modules/.pnpm/next@16.0.0/node_modules/next/dist";
    expect(
      packageDirOfSource(`${base}/compiled/react-dom/cjs/client.js`, root),
    ).toEqual({ dir: `${host}/dist/compiled/react-dom`, host });
    expect(packageDirOfSource(`${base}/esm/client/index.js`, root)).toEqual({
      dir: host,
      host: null,
    });
  });

  it("skips the app's own code, generated modules and missing packages", () => {
    expect(packageDirOfSource("/apps/mobile/index.js", root)).toBeNull();
    expect(packageDirOfSource("\0polyfill:external-require", root)).toBeNull();
    expect(
      packageDirOfSource(
        "/node_modules/.pnpm/gone@1.0.0/node_modules/gone/index.js",
        root,
      ),
    ).toBeNull();
  });
});

describe("packageDirsOfSourceMaps", () => {
  it("reads flat and sectioned maps, each package once", () => {
    const a = storePackage("a@1.0.0", "a");
    const b = storePackage("b@1.0.0", "b");
    write("out/flat.js.map", {
      sources: [
        "/node_modules/.pnpm/a@1.0.0/node_modules/a/index.js",
        "/node_modules/.pnpm/a@1.0.0/node_modules/a/other.js",
        "/apps/web/src/page.tsx",
        null,
      ],
    });
    write("out/sections.js.map", {
      sections: [
        {
          map: {
            sources: [
              "turbopack:///[project]/node_modules/.pnpm/b@1.0.0/node_modules/b/index.js",
            ],
          },
        },
      ],
    });
    expect(
      packageDirsOfSourceMaps(
        [join(root, "out/flat.js.map"), join(root, "out/sections.js.map")],
        root,
      ).map((p) => p.dir),
    ).toEqual([a, b]);
  });
});

describe("collectNotices", () => {
  it("pools identical texts, drops workspace packages, applies overrides", () => {
    const a = storePackage("a@1.0.0", "a", { license: "MIT" });
    const b = storePackage("b@1.0.0", "b", { license: "MIT" });
    const engine = storePackage(
      "engine@1.0.0",
      "engine",
      { license: "GPL" },
      "GNU GENERAL PUBLIC LICENSE",
    );
    const bare = storePackage("bare@1.0.0", "bare", {}, null);
    const own = storePackage(
      "@blindfold-chess+types@0.0.0",
      "@blindfold-chess/types",
    );
    const { packages, texts } = collectNotices(
      [a, b, engine, bare, own].map((dir) => ({ dir, host: null })),
      { engine: "GPL-3.0" },
    );
    expect(packages.map((p) => p.name)).toEqual(["a", "b", "bare", "engine"]);
    expect(texts).toEqual([MIT, "GNU GENERAL PUBLIC LICENSE"]);
    expect(packages.map((p) => p.textIndex)).toEqual([0, 0, null, 1]);
    expect(packages.find((p) => p.name === "engine")?.license).toBe("GPL-3.0");
    expect(packages.find((p) => p.name === "bare")?.license).toBe("UNKNOWN");
  });

  it("names a vendored copy by its directory, credits its host, and reads its licence from the text", () => {
    const host = storePackage("next@16.0.0", "next", {
      version: "16.0.0",
      repository: "vercel/next.js",
    });
    write(
      "node_modules/.pnpm/next@16.0.0/node_modules/next/dist/compiled/react-dom/package.json",
      { name: "react-dom-builtin" },
    );
    write(
      "node_modules/.pnpm/next@16.0.0/node_modules/next/dist/compiled/react-dom/LICENSE",
      "MIT License\n\nPermission is hereby granted, free of charge, ...",
    );
    const { packages } = collectNotices([
      { dir: `${host}/dist/compiled/react-dom`, host },
    ]);
    expect(packages).toEqual([
      {
        name: "react-dom",
        version: "16.0.0",
        license: "MIT",
        url: "https://github.com/vercel/next.js",
        bundledIn: "next@16.0.0",
        textIndex: 0,
      },
    ]);
  });
});

describe("urlOf", () => {
  it("turns the usual repository spellings into https URLs", () => {
    expect(urlOf({ repository: "facebook/react" })).toBe(
      "https://github.com/facebook/react",
    );
    expect(
      urlOf({ repository: { url: "git+https://github.com/a/b.git" } }),
    ).toBe("https://github.com/a/b");
    expect(urlOf({ repository: "git@github.com:a/b.git" })).toBe(
      "https://github.com/a/b",
    );
    expect(urlOf({ homepage: "http://insecure.example" })).toBeNull();
  });
});

describe("dependencyFingerprint", () => {
  function linkedApp(versionOfC: string) {
    write("app/package.json", {
      name: "app",
      version: "0.0.0",
      dependencies: { a: "*" },
    });
    write("app/node_modules/a/package.json", {
      name: "a",
      version: "1.0.0",
      dependencies: { c: "*" },
    });
    write("app/node_modules/c/package.json", {
      name: "c",
      version: versionOfC,
    });
    write("app/node_modules/extra/package.json", {
      name: "extra",
      version: "2.0.0",
    });
    return join(root, "app");
  }

  it("follows dependencies transitively, plus the extra roots", () => {
    const app = linkedApp("1.0.0");
    expect(dependencyClosure(app)).toEqual(["a@1.0.0", "c@1.0.0"]);
    expect(dependencyClosure(app, ["extra"])).toEqual([
      "a@1.0.0",
      "c@1.0.0",
      "extra@2.0.0",
    ]);
  });

  it("leaves out platform-specific packages, which only some machines install", () => {
    const app = linkedApp("1.0.0");
    write("app/node_modules/a/package.json", {
      name: "a",
      version: "1.0.0",
      dependencies: { c: "*" },
      optionalDependencies: { "a-darwin-arm64": "*", "a-linux-x64": "*" },
    });
    write("app/node_modules/a-darwin-arm64/package.json", {
      name: "a-darwin-arm64",
      version: "1.0.0",
      os: ["darwin"],
      cpu: ["arm64"],
    });
    expect(dependencyClosure(app)).toEqual(["a@1.0.0", "c@1.0.0"]);
  });

  it("changes when a transitive version changes", () => {
    const before = dependencyFingerprint(linkedApp("1.0.0"));
    expect(dependencyFingerprint(linkedApp("1.0.0"))).toBe(before);
    expect(dependencyFingerprint(linkedApp("1.0.1"))).not.toBe(before);
  });
});
