/**
 * What the Exp help tables show — the web FAQ's Exp answer and the app's Exp
 * help sheet both lay out the same two tables (module weights, the miss
 * bonus) from the scoring constants. The order, the rows and the multiplier
 * format live here so the two screens cannot drift from each other; each
 * screen keeps only its own labels.
 */
import { MISS_BONUS, NO_ACCURACY_BONUS_MULTIPLIER } from "./constants";

/**
 * The practice modules of the module-weight table, in the order they are
 * shown: lightweight first, the specialty modules last.
 *
 * Kept apart from `MODULE_WEIGHT` so the tables can present the modules in an
 * editorial order independent of the scoring data: `MODULE_WEIGHT` is keyed
 * by `menuType` with no meaningful order, and it also carries modules (the
 * puzzle) that the tables do not list.
 */
export const EXP_WEIGHT_TABLE_ORDER = [
  "coordinate_quiz",
  "square_colors",
  "legal_moves",
  "board_symmetry",
  "position_memory",
  "diagonal_quiz",
  "route_planner",
] as const;

/** A practice `menuType` listed in {@link EXP_WEIGHT_TABLE_ORDER}. */
export type ExpWeightTableModule = (typeof EXP_WEIGHT_TABLE_ORDER)[number];

/**
 * Rows of the miss-bonus (accuracy-bonus) table: one per rung of
 * `MISS_BONUS`, plus the row the ladder itself does not carry.
 *
 * `MISS_BONUS` stops at the last rung that still earns a bonus; any higher
 * miss count — today the 3-miss burst that ends a challenge — falls through
 * to `NO_ACCURACY_BONUS_MULTIPLIER`. That last row is derived from the last
 * rung rather than written out, so adding or removing a rung moves the table
 * with it instead of leaving it quietly showing stale multipliers.
 */
export const MISS_BONUS_TABLE_ROWS: readonly {
  misses: number;
  multiplier: number;
}[] = [
  ...MISS_BONUS,
  {
    misses: (MISS_BONUS.at(-1)?.misses ?? -1) + 1,
    multiplier: NO_ACCURACY_BONUS_MULTIPLIER,
  },
];

/**
 * Formats a multiplier the way the tables read it: `×1.5`, `×1.0`.
 *
 * Always at least one decimal place, so 1 renders as `×1.0` alongside
 * `×1.5`; and never rounded away, so a two-decimal rung would print in full
 * instead of collapsing onto its neighbour.
 */
export function formatMultiplier(multiplier: number): string {
  const decimals = (multiplier.toString().split(".")[1] ?? "").length;
  return `×${multiplier.toFixed(Math.max(1, decimals))}`;
}
