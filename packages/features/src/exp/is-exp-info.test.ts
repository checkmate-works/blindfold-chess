import { describe, expect, it } from "vitest";

import { isExpInfo } from "./is-exp-info";

const complete = {
  earnedExp: 30,
  totalExp: 1200,
  level: 7,
  levelUp: false,
  progressPercent: 42,
};

const FIELDS = Object.keys(complete) as (keyof typeof complete)[];

describe("isExpInfo", () => {
  it("accepts a value carrying all five fields", () => {
    expect(isExpInfo(complete)).toBe(true);
  });

  it("ignores fields it does not know", () => {
    expect(isExpInfo({ ...complete, extra: "x" })).toBe(true);
  });

  it.each(FIELDS)("rejects a value missing %s", (field) => {
    const { [field]: _omitted, ...rest } = complete;
    expect(isExpInfo(rest)).toBe(false);
  });

  it.each(FIELDS)("rejects a value whose %s has the wrong type", (field) => {
    const wrong = typeof complete[field] === "number" ? "1" : 1;
    expect(isExpInfo({ ...complete, [field]: wrong })).toBe(false);
  });

  it("rejects the three-field shape that once passed the AI-game check", () => {
    expect(isExpInfo({ earnedExp: 30, totalExp: 1200, level: 7 })).toBe(false);
  });

  it.each([null, undefined, 0, "exp", [], true])("rejects %j", (value) => {
    expect(isExpInfo(value)).toBe(false);
  });
});
