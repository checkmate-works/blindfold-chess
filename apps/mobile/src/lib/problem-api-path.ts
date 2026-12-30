import type { MobileProblemKind } from "@blindfold-chess/features/mobile-api";

/**
 * Where the mobile API keeps the problems of each kind. Everything about one
 * kind is under its path: the lists (`/browse`, `/mine`, `/liked`), a problem
 * by its id, and what belongs to that problem (`/<id>/author`, `/<id>/like`).
 */
export const PROBLEM_API_PATHS = {
  puzzle: "/puzzles",
  memoryPosition: "/position-memory",
} as const satisfies Record<MobileProblemKind, string>;

/** The path of one problem, to which what belongs to it is appended. */
export function problemApiPath(problem: {
  readonly kind: MobileProblemKind;
  readonly id: string;
}): string {
  return `${PROBLEM_API_PATHS[problem.kind]}/${encodeURIComponent(problem.id)}`;
}
