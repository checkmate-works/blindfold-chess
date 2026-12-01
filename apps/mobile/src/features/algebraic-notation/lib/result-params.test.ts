import { describe, expect, it } from "vitest";
import { ALGEBRAIC_NOTATION_QUESTIONS } from "@blindfold-chess/features/algebraic-notation";

import { parseAnswers, serializeAnswers } from "./result-params";

const [first, second] = ALGEBRAIC_NOTATION_QUESTIONS;

describe("algebraic notation result params", () => {
  it("round-trips the answers in order, graded against their questions", () => {
    const data = serializeAnswers([
      { questionId: first!.id, selected: first!.correctAnswer },
      { questionId: second!.id, selected: "kd6" },
    ]);

    expect(parseAnswers(data)).toEqual([
      { question: first, selected: first!.correctAnswer, correct: true },
      { question: second, selected: "kd6", correct: false },
    ]);
  });

  it("gives an empty list for a missing or malformed param", () => {
    expect(parseAnswers(undefined)).toEqual([]);
    expect(parseAnswers("not json")).toEqual([]);
    expect(parseAnswers('{"q":1}')).toEqual([]);
  });

  it("drops entries that name no question or carry no answer", () => {
    const data = JSON.stringify([
      { q: 9999, a: "e4" },
      { q: first!.id },
      { q: first!.id, a: "E4" },
    ]);

    expect(parseAnswers(data)).toEqual([
      { question: first, selected: "E4", correct: false },
    ]);
  });
});
