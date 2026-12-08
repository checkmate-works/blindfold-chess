import { describe, expect, it } from "vitest";

import { linkTarget } from "./link-target";

describe("linkTarget", () => {
  it("opens another site by its URL", () => {
    expect(linkTarget("https://apps.apple.com/app/id1")).toEqual({
      kind: "external",
      url: "https://apps.apple.com/app/id1",
    });
  });

  it("switches to a tab for a tab's bare path, with or without a query", () => {
    expect(linkTarget("/practice")).toEqual({ kind: "tab", path: "/practice" });
    expect(linkTarget("/learn?tag=basics")).toEqual({
      kind: "tab",
      path: "/learn?tag=basics",
    });
  });

  it("pushes an app screen for a page the app has", () => {
    expect(linkTarget("/learn/coordinates")).toEqual({
      kind: "screen",
      path: "/learn/coordinates",
    });
    expect(linkTarget("/announcements/v0.15.0")).toEqual({
      kind: "screen",
      path: "/announcements/v0.15.0",
    });
  });

  it("matches an app screen behind the web's locale segment", () => {
    expect(linkTarget("/ja/learn/coordinates")).toEqual({
      kind: "screen",
      path: "/learn/coordinates",
    });
    expect(linkTarget("/pt-BR/practice")).toEqual({
      kind: "tab",
      path: "/practice",
    });
  });

  it("opens a web page the app has no screen for, keeping its locale", () => {
    expect(linkTarget("/en/android-beta")).toEqual({
      kind: "web",
      path: "/en/android-beta",
    });
    expect(linkTarget("/ranking")).toEqual({ kind: "web", path: "/ranking" });
  });

  it("does not take a first segment that is not a locale for one", () => {
    expect(linkTarget("/learning/x")).toEqual({
      kind: "web",
      path: "/learning/x",
    });
  });

  it("opens nothing for links the app cannot follow", () => {
    expect(linkTarget("mailto:hello@example.com")).toEqual({ kind: "none" });
    expect(linkTarget("#section")).toEqual({ kind: "none" });
    expect(linkTarget("//evil.example/x")).toEqual({ kind: "none" });
    expect(linkTarget("")).toEqual({ kind: "none" });
  });
});
