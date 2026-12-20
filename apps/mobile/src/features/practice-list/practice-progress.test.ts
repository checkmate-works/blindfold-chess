import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import en from "../../i18n/resources/en.json";
import { practiceProgressLabel } from "./practice-progress";

describe("practiceProgressLabel", () => {
  const i18n = i18next.createInstance();
  beforeAll(async () => {
    await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  });

  it("shows the done mark for a single challenge once tried, and nothing before", () => {
    expect(practiceProgressLabel({ done: 1, total: 1 }, i18n.t)).toEqual({
      kind: "done",
      accessibilityLabel: "Tried",
    });
    expect(
      practiceProgressLabel({ done: 0, total: 1 }, i18n.t),
    ).toBeUndefined();
  });

  it("shows n / N for several challenges, even before any is tried", () => {
    expect(practiceProgressLabel({ done: 0, total: 3 }, i18n.t)).toEqual({
      kind: "count",
      value: "0 / 3",
      accessibilityLabel: "Tried 0 / 3",
    });
  });

  it("shows the done mark, not N / N, once every one of several challenges is tried", () => {
    expect(practiceProgressLabel({ done: 2, total: 3 }, i18n.t)).toEqual({
      kind: "count",
      value: "2 / 3",
      accessibilityLabel: "Tried 2 / 3",
    });
    expect(practiceProgressLabel({ done: 3, total: 3 }, i18n.t)).toEqual({
      kind: "done",
      accessibilityLabel: "Tried",
    });
  });

  it("shows nothing for a practice without challenges", () => {
    expect(practiceProgressLabel(undefined, i18n.t)).toBeUndefined();
  });
});
