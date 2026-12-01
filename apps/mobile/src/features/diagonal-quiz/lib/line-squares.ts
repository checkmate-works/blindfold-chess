/**
 * The squares an answer to one line is written with, to draw each as a
 * chip: "c1-h6" is its two ends, "a8" (a corner's one-square line) is one
 * square. An empty answer has none. The player's answer goes through the
 * same split, so a typed answer the grader refused is still shown as the
 * player wrote it, end by end.
 */
export function lineSquares(answer: string | undefined): string[] {
  if (!answer) return [];
  return answer
    .split("-")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}
