import { resolve } from "path";
import { describe, expect, it } from "vitest";

import { dependencyFingerprint } from "@blindfold-chess/license-notices";

import {
  ENGINE_PACKAGE_NAME,
  findEnginePackage,
  findPackage,
  libraryPackages,
  licenseTextOf,
} from "./catalog";
import {
  DEPENDENCY_FINGERPRINT,
  LICENSED_PACKAGES,
  LICENSE_TEXTS,
} from "./generated/packages";
import { EXTRA_PACKAGES } from "./sources";
import { packageKey } from "./types";

describe("the generated license list", () => {
  it("was generated from the dependencies installed now", () => {
    const appDir = resolve(__dirname, "../../..");
    expect(
      dependencyFingerprint(appDir, EXTRA_PACKAGES),
      "The app's dependencies changed since the license list was generated: run `pnpm bundle-licenses` in apps/mobile and commit the result.",
    ).toBe(DEPENDENCY_FINGERPRINT);
  });

  it("carries the bundled chess engine with its GPL text and source", () => {
    const engine = findEnginePackage();
    expect(engine?.license).toBe("GPL-3.0");
    expect(engine?.url).toMatch(/^https:\/\/github\.com\//);
    expect(licenseTextOf(engine!)).toContain("GNU GENERAL PUBLIC LICENSE");
  });

  it("lists what the bundle holds, not what only builds it", () => {
    const names = new Set(LICENSED_PACKAGES.map((p) => p.name));
    for (const name of ["react", "react-native", "expo", "chess.js"]) {
      expect(names).toContain(name);
    }
    for (const name of ["@babel/core", "metro", "typescript"]) {
      expect(names).not.toContain(name);
    }
  });

  it("leaves out the workspace's own packages", () => {
    expect(
      LICENSED_PACKAGES.filter((p) => p.name.startsWith("@blindfold-chess/")),
    ).toEqual([]);
  });

  it("points every text index at a stored text, and opens links over https", () => {
    for (const pkg of LICENSED_PACKAGES) {
      if (pkg.textIndex !== null) {
        expect(LICENSE_TEXTS[pkg.textIndex]).toBeTruthy();
      }
      if (pkg.url !== null) expect(pkg.url).toMatch(/^https:\/\//);
    }
  });
});

describe("libraryPackages", () => {
  it("leaves the engine out of the library list", () => {
    expect(
      libraryPackages("").some((p) => p.name === ENGINE_PACKAGE_NAME),
    ).toBe(false);
  });

  it("filters by name, ignoring case and surrounding spaces", () => {
    const found = libraryPackages("  REACT-NATIVE ");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((p) => p.name.includes("react-native"))).toBe(true);
  });
});

describe("findPackage", () => {
  it("finds a package by its name@version key", () => {
    const pkg = LICENSED_PACKAGES[0]!;
    expect(findPackage(packageKey(pkg))).toBe(pkg);
    expect(findPackage("no-such-package@0.0.0")).toBeUndefined();
  });
});
