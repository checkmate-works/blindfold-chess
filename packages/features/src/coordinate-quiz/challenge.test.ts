import type { Square } from "@blindfold-chess/types";
import { describe, expect, it } from "vitest";

import {
  COORDINATE_QUIZ_FEEDBACK_MS,
  COORDINATE_RECENT_SQUARE_WINDOW,
  coordinateQuizChallengeDefinition as definition,
  generateCoordinateTrainingBatch,
} from "./challenge";
import { generateSingleQuestion } from "./logic";
import { seededRng } from "../__test-support__/seeded-rng";

describe("coordinateQuizChallengeDefinition", () => {
  describe("parseSettings", () => {
    it("accepts an orientation from the enum", () => {
      expect(definition.parseSettings({ boardOrientation: "random" })).toEqual({
        boardOrientation: "random",
      });
    });

    it("accepts and drops a feedbackSpeed sent by an older client or saved settings", () => {
      expect(
        definition.parseSettings({
          boardOrientation: "black",
          feedbackSpeed: "slow",
        }),
      ).toEqual({ boardOrientation: "black" });
    });

    it("rejects an orientation outside the enum, so no arbitrary leaderboard key can be made", () => {
      expect(
        definition.parseSettings({ boardOrientation: "sideways" }),
      ).toBeNull();
      expect(definition.parseSettings({})).toBeNull();
    });

    it("rejects non-objects", () => {
      expect(definition.parseSettings(null)).toBeNull();
      expect(definition.parseSettings(undefined)).toBeNull();
      expect(definition.parseSettings("white")).toBeNull();
      expect(definition.parseSettings(["white", "fast"])).toBeNull();
    });
  });

  it("keys the leaderboard by orientation, as existing rankings are keyed", () => {
    expect(definition.leaderboardKey({ boardOrientation: "black" })).toBe(
      "black",
    );
  });

  describe("generateQuestions", () => {
    const settings = { boardOrientation: "random" } as const;

    it("returns count questions", () => {
      expect(
        definition.generateQuestions(settings, 144, seededRng(1)),
      ).toHaveLength(144);
    });

    it("draws the same sequence as generateSingleQuestion with the last 8 targets excluded", () => {
      const expectedRng = seededRng(42);
      const expected = [];
      let recent: Square[] = [];
      for (let i = 0; i < 50; i++) {
        const question = generateSingleQuestion("random", recent, expectedRng);
        recent = [question.targetSquare, ...recent].slice(0, 8);
        expected.push(question);
      }

      expect(definition.generateQuestions(settings, 50, seededRng(42))).toEqual(
        expected,
      );
    });

    it("never repeats a target within the recent window", () => {
      const questions = definition.generateQuestions(
        settings,
        144,
        seededRng(7),
      );
      questions.forEach((question, i) => {
        const window = questions
          .slice(Math.max(0, i - COORDINATE_RECENT_SQUARE_WINDOW), i)
          .map((q) => q.targetSquare);
        expect(window).not.toContain(question.targetSquare);
      });
    });
  });

  describe("grading", () => {
    const question = { targetSquare: "e4", orientation: "white" } as const;

    it("grades the target square correct", () => {
      const answer = definition.parseAnswer("e4");
      expect(answer).toBe("e4");
      expect(definition.grade(question, answer!)).toBe(true);
    });

    it("parses another real square and grades it incorrect", () => {
      const answer = definition.parseAnswer("d5");
      expect(answer).toBe("d5");
      expect(definition.grade(question, answer!)).toBe(false);
    });

    it("returns null only for a value that is not a square", () => {
      expect(definition.parseAnswer("z9")).toBeNull();
      expect(definition.parseAnswer(42)).toBeNull();
      expect(definition.parseAnswer(undefined)).toBeNull();
    });
  });

  it("flashes for a fixed 600 ms after right and wrong answers alike", () => {
    expect(COORDINATE_QUIZ_FEEDBACK_MS).toBe(600);
    for (const correct of [true, false]) {
      expect(
        definition.feedbackMs({ boardOrientation: "white" }, correct),
      ).toBe(COORDINATE_QUIZ_FEEDBACK_MS);
    }
  });

  it("allows 450 ms mean thinking time and 144 questions", () => {
    expect(definition.minMeanThinkMs).toBe(450);
    expect(definition.maxQuestions).toBe(144);
  });
});

describe("generateCoordinateTrainingBatch", () => {
  it("returns the requested number of questions", () => {
    expect(generateCoordinateTrainingBatch("white", 100)).toHaveLength(100);
  });

  it("has no repeated target in any run of window + 1 consecutive questions", () => {
    const questions = generateCoordinateTrainingBatch(
      "white",
      200,
      seededRng(11),
    );
    const span = COORDINATE_RECENT_SQUARE_WINDOW + 1;
    for (let start = 0; start + span <= questions.length; start++) {
      const targets = questions
        .slice(start, start + span)
        .map((q) => q.targetSquare);
      expect(new Set(targets).size).toBe(span);
    }
  });

  it("resolves a random orientation per question to white or black", () => {
    const orientations = new Set(
      generateCoordinateTrainingBatch("random", 50, seededRng(3)).map(
        (q) => q.orientation,
      ),
    );
    expect([...orientations].sort()).toEqual(["black", "white"]);
  });

  it("produces the same list as the challenge's generateQuestions for the same seed", () => {
    expect(generateCoordinateTrainingBatch("black", 30, seededRng(5))).toEqual(
      definition.generateQuestions(
        { boardOrientation: "black" },
        30,
        seededRng(5),
      ),
    );
  });
});
