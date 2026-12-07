import { describe, expect, it } from "vitest";

import { resolveSentryBuildOptions, TRACES_SAMPLE_RATE } from "./options";

const DSN = "https://key@o1.ingest.sentry.io/2";

describe("resolveSentryBuildOptions", () => {
  it("sends from a release build that has a DSN", () => {
    const options = resolveSentryBuildOptions({
      env: { dsn: DSN },
      isDev: false,
    });
    expect(options.enabled).toBe(true);
    expect(options.dsn).toBe(DSN);
    expect(options.tracesSampleRate).toBe(TRACES_SAMPLE_RATE);
  });

  it("sends nothing from a build without a DSN", () => {
    for (const dsn of [undefined, ""]) {
      const options = resolveSentryBuildOptions({
        env: { dsn, enableInDev: "1" },
        isDev: false,
      });
      expect(options.enabled).toBe(false);
      expect(options.dsn).toBeUndefined();
    }
  });

  it("sends nothing from a development build unless asked to", () => {
    expect(
      resolveSentryBuildOptions({ env: { dsn: DSN }, isDev: true }).enabled,
    ).toBe(false);
    expect(
      resolveSentryBuildOptions({
        env: { dsn: DSN, enableInDev: "1" },
        isDev: true,
      }).enabled,
    ).toBe(true);
  });

  it("propagates traces to the mobile API's origin only", () => {
    expect(
      resolveSentryBuildOptions({
        env: { dsn: DSN, apiOrigin: "https://www.blindfold-chess.online/" },
        isDev: false,
      }).tracePropagationTargets,
    ).toEqual(["https://www.blindfold-chess.online"]);
    expect(
      resolveSentryBuildOptions({ env: { dsn: DSN }, isDev: false })
        .tracePropagationTargets,
    ).toEqual([]);
  });
});
