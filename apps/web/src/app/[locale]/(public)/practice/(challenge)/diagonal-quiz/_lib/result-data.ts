import { parseEncodedJson } from '@blindfold-chess/features/common';
import {
  type DiagonalQuestionResult,
  decodeDiagonalQuizResults,
} from '@blindfold-chess/features/diagonal-quiz';

/**
 * The question list the challenge hands its result page in the `data` param,
 * with minified keys: s = square, c = isCorrect, dc = isDiagonalCorrect,
 * ac = isAntiDiagonalCorrect, cd = correctDiagonal, ca = correctAntiDiagonal,
 * ud = userDiagonal, ua = userAntiDiagonal, t = timedOut (present only on the
 * question the time limit cut off). The flags are written as 1 / 0.
 *
 * The param arrives through the URL, so anything can be in it: a value that
 * is not a JSON array is an empty list, and an entry without a valid square
 * and both correct diagonals is dropped rather than rendered — the result
 * board is drawn from the square, and a non-string field would be handed to
 * React as a child and throw.
 */
export function parseDiagonalQuizResults(dataParam: string | null): DiagonalQuestionResult[] {
  return decodeDiagonalQuizResults(parseEncodedJson(dataParam));
}
