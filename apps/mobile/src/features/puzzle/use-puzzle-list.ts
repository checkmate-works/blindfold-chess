import { useCachedResource } from "../../lib/cached-resource";
import { fetchPuzzleList, isPuzzleList } from "./puzzles-api";

/**
 * `GET /puzzles` (the Daily Puzzle and the featured set) for `DailyPuzzleCard` and
 * the puzzle list, through one cached read: both show the last good answer
 * at once and refresh it on focus, and whichever screen read last leaves
 * the answer ready for the other (`useCachedResource`).
 *
 * The cached daily puzzle can be yesterday's for the moment the refresh
 * takes after the UTC date turns; the refresh replaces it in place.
 */
export function usePuzzleList() {
  return useCachedResource("puzzles", fetchPuzzleList, isPuzzleList);
}
