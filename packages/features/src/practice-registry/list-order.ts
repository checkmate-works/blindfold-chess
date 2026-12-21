import type { PracticeMenuType } from "./registry";

/**
 * The order both apps' practice lists show the modules in: the web's
 * `/practice` and the app's practice tab.
 *
 * @description
 * The two lists used to keep an order each (the web grouped its modules by
 * difficulty band, the app kept its own table's order), so the same module
 * sat in a different place on each. This is the app's order, which the web
 * took over when its list was made to match the app's. Each list splits it
 * into its timed challenges and its free-play drills, so the challenges
 * come first here as well.
 *
 * Every registered module is listed exactly once: one missing fails to
 * compile below, and a duplicate fails `list-order.test.ts`.
 */
export const PRACTICE_LIST_ORDER = [
  "coordinate_quiz",
  "legal_moves",
  "board_symmetry",
  "square_colors",
  "diagonal_quiz",
  "route_planner",
  "quadrant_anchors",
  "knight_tour",
  "algebraic_notation",
  "fen",
  "position_memory",
  "recall",
  "puzzle",
] as const satisfies readonly PracticeMenuType[];

/**
 * Names a registered module that {@link PRACTICE_LIST_ORDER} leaves out;
 * `never` while the list is complete. The assignment below fails to
 * compile with the missing module in the error.
 */
type MenuTypeMissingFromListOrder = Exclude<
  PracticeMenuType,
  (typeof PRACTICE_LIST_ORDER)[number]
>;
const _listOrderIsComplete: [MenuTypeMissingFromListOrder] extends [never]
  ? true
  : MenuTypeMissingFromListOrder = true;
void _listOrderIsComplete;

/**
 * `items` sorted into {@link PRACTICE_LIST_ORDER}, each read as a module
 * through `menuTypeOf`. A new array; `items` is left as it is.
 */
export function sortByPracticeListOrder<T>(
  items: readonly T[],
  menuTypeOf: (item: T) => PracticeMenuType,
): T[] {
  const order: readonly PracticeMenuType[] = PRACTICE_LIST_ORDER;
  return [...items].sort(
    (a, b) => order.indexOf(menuTypeOf(a)) - order.indexOf(menuTypeOf(b)),
  );
}
