import { describe, expect, it } from "vitest";

import en from "../../i18n/resources/en.json";
import { moderationErrorKey } from "./moderation-errors";

function lookup(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      en,
    );
}

describe("moderationErrorKey", () => {
  it.each([
    "rateLimited",
    "targetNotFound",
    "cannotReportOwnContent",
    "detailsRequired",
    "detailsTooLong",
    "offline",
    "userNotFound",
  ])("gives %s words of its own", (code) => {
    expect(moderationErrorKey(code)).toBe(`moderation.errors.${code}`);
  });

  it.each([
    "signedOut",
    "profileRequired",
    "cannotBlockSelf",
    "serverError",
    "banned",
  ])("reads %s as the generic failure", (code) => {
    expect(moderationErrorKey(code)).toBe("moderation.errors.generic");
  });

  it("names only keys the dictionary has", () => {
    for (const code of ["rateLimited", "offline", "userNotFound", "anything"]) {
      expect(typeof lookup(moderationErrorKey(code))).toBe("string");
    }
  });
});
