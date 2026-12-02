import { isJsonObject } from "../common/encoded-json";
import { isString } from "../common/pick-valid-fields";
import { isValidSquare } from "../common/utils";
import type { DiagonalQuestionResult } from "./types";

/** Expand the shared short-key result payload after the route decodes its JSON. */
export function decodeDiagonalQuizResults(
  parsed: unknown,
): DiagonalQuestionResult[] {
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item: unknown): DiagonalQuestionResult[] => {
    if (
      !isJsonObject(item) ||
      !isString(item.s) ||
      !isValidSquare(item.s) ||
      !isString(item.cd) ||
      !isString(item.ca)
    ) {
      return [];
    }
    return [
      {
        square: item.s,
        isCorrect: item.c === 1,
        isDiagonalCorrect: item.dc === 1,
        isAntiDiagonalCorrect: item.ac === 1,
        correctDiagonal: item.cd,
        correctAntiDiagonal: item.ca,
        ...(isString(item.ud) ? { userDiagonal: item.ud } : {}),
        ...(isString(item.ua) ? { userAntiDiagonal: item.ua } : {}),
        ...(item.t === 1 ? { timedOut: true } : {}),
      },
    ];
  });
}
