import { describe, expect, it } from "vitest";

import { accountRouteFor, homeHrefFor } from "../onboarding-routes";
import { onboardingSlides } from "../slides";

describe("where the introduction leaves the player", () => {
  it("opens home with its tour after the last slide", () => {
    expect(homeHrefFor("home")).toEqual({
      pathname: "/",
      params: { onboarding: "tour" },
    });
    expect(accountRouteFor("home")).toBeNull();
  });

  it("opens home plain on a skip", () => {
    expect(homeHrefFor("skip")).toBe("/");
    expect(accountRouteFor("skip")).toBeNull();
  });

  it.each([
    ["sign-up", "/sign-up"],
    ["sign-in", "/sign-in"],
  ] as const)("opens %s over a plain home", (exit, route) => {
    expect(homeHrefFor(exit)).toBe("/");
    expect(accountRouteFor(exit)).toBe(route);
  });
});

describe("which slides a viewing shows", () => {
  it("ends on the account slide for a guest", () => {
    expect(onboardingSlides(true)).toEqual([
      "practice",
      "dojo",
      "play",
      "account",
    ]);
  });

  it("leaves the account slide out otherwise", () => {
    expect(onboardingSlides(false)).toEqual(["practice", "dojo", "play"]);
  });
});
