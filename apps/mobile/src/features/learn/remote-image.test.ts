import { describe, expect, it } from "vitest";

import { phoneScreenshotSize, remoteImageUri } from "./remote-image";

describe("remoteImageUri", () => {
  const origin = "https://www.example.test";

  it("resolves a web path against the web app", () => {
    expect(
      remoteImageUri("/images/android-beta/app-voice-en.webp", origin),
    ).toBe("https://www.example.test/images/android-beta/app-voice-en.webp");
    expect(remoteImageUri("/images/a.png", `${origin}/`)).toBe(
      "https://www.example.test/images/a.png",
    );
  });

  it("keeps an https URL as it is", () => {
    expect(remoteImageUri("https://cdn.example.test/a.png", origin)).toBe(
      "https://cdn.example.test/a.png",
    );
  });

  it("refuses what the app cannot draw", () => {
    expect(remoteImageUri("/images/learn/x.svg", origin)).toBeNull();
    expect(remoteImageUri("http://example.test/a.png", origin)).toBeNull();
    expect(remoteImageUri("//example.test/a.png", origin)).toBeNull();
    expect(remoteImageUri("images/a.png", origin)).toBeNull();
    expect(remoteImageUri("", origin)).toBeNull();
  });
});

describe("phoneScreenshotSize", () => {
  it("is as tall as allowed when the row has room", () => {
    expect(phoneScreenshotSize(0.5, 300, 256)).toEqual({
      width: 128,
      height: 256,
    });
  });

  it("shrinks to its share of a crowded row, keeping its proportions", () => {
    expect(phoneScreenshotSize(0.5, 100, 256)).toEqual({
      width: 100,
      height: 200,
    });
  });
});
