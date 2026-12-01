import {
  ALGEBRAIC_NOTATION_QUESTIONS,
  type AlgebraicNotationQuestion,
  isCorrectAnswer,
} from "@blindfold-chess/features/algebraic-notation";

/** One question as answered in a run, for the result's problem list. */
export type AnsweredQuestion = {
  question: AlgebraicNotationQuestion;
  /** The option the player picked. */
  selected: string;
  correct: boolean;
};

/**
 * One answer in the result route's `data` param: q the question's id, a
 * the option picked. The question set is fixed, so the position, the
 * choices and the explanation are looked up by id rather than sent.
 */
type SerializedAnswer = { q: number; a: string };

/** The session's answers, in order, as the result screen's `data` param. */
export function serializeAnswers(
  answers: readonly { questionId: number; selected: string }[],
): string {
  return JSON.stringify(
    answers.map((a): SerializedAnswer => ({ q: a.questionId, a: a.selected })),
  );
}

/**
 * The inverse of {@link serializeAnswers}, with each answer joined to its
 * question and graded. A missing or malformed param gives an empty list,
 * and an entry naming no question (a hand-made deep link) is dropped, so
 * the screen shows what it can instead of failing.
 */
export function parseAnswers(data: string | undefined): AnsweredQuestion[] {
  if (!data) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item: unknown): AnsweredQuestion[] => {
    if (typeof item !== "object" || item === null) return [];
    const { q, a } = item as Partial<Record<keyof SerializedAnswer, unknown>>;
    if (typeof a !== "string") return [];
    const question = ALGEBRAIC_NOTATION_QUESTIONS.find(
      (candidate) => candidate.id === q,
    );
    if (!question) return [];
    return [{ question, selected: a, correct: isCorrectAnswer(question, a) }];
  });
}
