/** The two kinds of problem members make, as the mobile API names them. */
export const MOBILE_PROBLEM_KINDS = ["puzzle", "memoryPosition"] as const;
export type MobileProblemKind = (typeof MOBILE_PROBLEM_KINDS)[number];

export function isMobileProblemKind(
  value: unknown,
): value is MobileProblemKind {
  return MOBILE_PROBLEM_KINDS.some((kind) => kind === value);
}
