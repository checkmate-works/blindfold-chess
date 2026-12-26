import type { OwnProblemKind } from "../own-problems/own-problems-api";

/** The page of a problem, titled at once with the title already at hand. */
export function problemPage(kind: OwnProblemKind, id: string, title: string) {
  return {
    pathname:
      kind === "puzzle"
        ? ("/practice/puzzle/[id]" as const)
        : ("/practice/position-memory/[id]" as const),
    params: { id, title },
  };
}
