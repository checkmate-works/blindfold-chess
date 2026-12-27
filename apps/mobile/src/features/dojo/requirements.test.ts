import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import {
  EARNED_RANK_SLUGS,
  RANK_REQUIREMENTS,
  isRequirementPlayableOnMobile,
} from "@blindfold-chess/features/dojo-ranks";
import { isGameWinRequirement } from "@blindfold-chess/features/dojo-journey";

import en from "../../i18n/resources/en.json";
import ja from "../../i18n/resources/ja.json";
import {
  guidePath,
  parseHighestRank,
  requirementLabel,
  requirementTarget,
} from "./requirements";

const ALL_REQUIREMENTS = EARNED_RANK_SLUGS.flatMap(
  (slug) => RANK_REQUIREMENTS[slug],
);

describe("requirementTarget", () => {
  it("sends every challenge requirement to a setup screen the app has", () => {
    const targets = ALL_REQUIREMENTS.filter(isRequirementPlayableOnMobile).map(
      requirementTarget,
    );
    expect(targets).toContainEqual({
      kind: "practice",
      pathname: "/practice/square-colors",
    });
    expect(targets).toContainEqual({
      kind: "practice",
      pathname: "/practice/route-planner?piece=knight",
    });
    expect(targets.every((target) => target.kind === "practice")).toBe(true);
  });

  it("opens a challenge's setup on the key its requirement names", () => {
    expect(requirementTarget(RANK_REQUIREMENTS["4kyu"][2]!)).toEqual({
      kind: "practice",
      pathname: "/practice/legal-moves?piece=bishop",
    });
    expect(requirementTarget(RANK_REQUIREMENTS["5kyu"][1]!)).toEqual({
      kind: "practice",
      pathname: "/practice/coordinate-quiz?orientation=white",
    });
    expect(requirementTarget(RANK_REQUIREMENTS["3kyu"][1]!)).toEqual({
      kind: "practice",
      pathname: "/practice/route-planner?piece=bishop",
    });
  });

  it("sends every exam problem to its rank's exam screen", () => {
    for (const requirement of RANK_REQUIREMENTS["2kyu"]) {
      expect(requirementTarget(requirement)).toEqual({
        kind: "practice",
        pathname: "/dojo/exams/2kyu",
      });
    }
  });

  it("sends a game requirement to the AI-game setup in the app", () => {
    for (const requirement of [
      ...RANK_REQUIREMENTS["1kyu"],
      ...RANK_REQUIREMENTS["1dan"],
    ].filter(isGameWinRequirement)) {
      expect(requirementTarget(requirement)).toEqual({
        kind: "practice",
        pathname: "/play/ai-game",
      });
    }
    expect(RANK_REQUIREMENTS["1dan"].some(isGameWinRequirement)).toBe(true);
    expect(RANK_REQUIREMENTS["1kyu"].some(isGameWinRequirement)).toBe(true);
  });

  it("leaves no requirement of any rank on the web", () => {
    expect(
      ALL_REQUIREMENTS.map(requirementTarget).filter(
        (target) => target.kind === "web",
      ),
    ).toEqual([]);
  });
});

describe("requirementLabel", () => {
  const t = i18next.createInstance();
  beforeAll(async () => {
    await t.init({
      lng: "ja",
      resources: { ja: { translation: ja }, en: { translation: en } },
    });
  });

  it("finds a string for every requirement in every rank", async () => {
    for (const lng of ["ja", "en"]) {
      await t.changeLanguage(lng);
      for (const requirement of ALL_REQUIREMENTS) {
        const label = requirementLabel(requirement, t.t);
        expect(label).not.toMatch(/ranks\.|\{\{/);
      }
    }
  });

  it("names an exam problem with its rank and kind", async () => {
    await t.changeLanguage("en");
    expect(requirementLabel(RANK_REQUIREMENTS["2kyu"][1]!, t.t)).toBe(
      "Pass the 2nd Kyū exam: Puzzle",
    );
  });

  it("reads a challenge score with its piece and threshold", async () => {
    await t.changeLanguage("ja");
    expect(requirementLabel(RANK_REQUIREMENTS["4kyu"][1]!, t.t)).toBe(
      "合法手チャレンジ（ナイト）でスコア20以上",
    );
  });

  it("asks for a won game in one short line, without publishing it", async () => {
    await t.changeLanguage("ja");
    const hiddenBoard = RANK_REQUIREMENTS["1dan"].find(
      (r) => r.type === "game_publish_win_hidden_board",
    )!;
    // The label is a button's: the start position and the peek allowance
    // are the row's subtitle and the AI-game setup's rank-goal sheet.
    expect(requirementLabel(hiddenBoard, t.t)).toBe("盤面を隠したままAIに勝つ");
    for (const lng of ["ja", "en"]) {
      await t.changeLanguage(lng);
      for (const requirement of ALL_REQUIREMENTS.filter(isGameWinRequirement)) {
        expect(requirementLabel(requirement, t.t)).not.toMatch(/公開|publish/i);
      }
    }
  });
});

describe("guidePath", () => {
  it("opens the in-app guide of the ranks that have one", () => {
    expect(guidePath("mukyu")).toBe("/dojo/guides/mukyu");
    expect(guidePath("5kyu")).toBe("/dojo/guides/5kyu");
    expect(guidePath("1dan")).toBeUndefined();
  });
});

describe("parseHighestRank", () => {
  it("keeps known slugs and drops the rest", () => {
    expect(parseHighestRank("3kyu")).toBe("3kyu");
    expect(parseHighestRank("9dan")).toBeUndefined();
    expect(parseHighestRank(null)).toBeUndefined();
  });
});
