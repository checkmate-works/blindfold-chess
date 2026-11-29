import type { LeaderboardPeriod } from "../challenge-records/leaderboard-page";
import type { ExpInfo } from "../exp/types";
import type { PuzzleSolutionMove } from "../puzzle/types";

/**
 * Response bodies of the web app's mobile API (`/api/mobile/v1/*`), shared
 * so the route that writes one and the app that reads it name the same
 * shape. Types only: the app still checks every body at runtime before
 * trusting it, since a 2xx is no proof the body came from this API.
 */

/** A featured puzzle or position-memory problem as a list row draws it. */
export type MobileTitledPositionSummary = {
  id: string;
  title: string;
  fen: string;
};

/** A featured puzzle's page: the row, the description and every answer line. */
export type MobilePuzzle = MobileTitledPositionSummary & {
  description: string | null;
  solutions: PuzzleSolutionMove[][];
};

/** A featured position-memory problem's page: the row plus the description. */
export type MobileMemoryPosition = MobileTitledPositionSummary & {
  description: string | null;
};

export type MobileAnnouncementSummary = {
  slug: string;
  title: string;
  /** ISO 8601. Always set: an announcement without it is not published. */
  publishedAt: string;
  pinned: boolean;
};

export type MobileAnnouncementPage = {
  items: MobileAnnouncementSummary[];
  /** The page returned, 1-based; a page past the end is clamped to the last. */
  page: number;
  /** At least 1, so an empty list is one empty page. */
  totalPages: number;
};

export type MobileAnnouncement = {
  slug: string;
  title: string;
  /** Markdown, the same source the web's page renders. */
  content: string;
  /** ISO 8601. */
  publishedAt: string;
};

/** The viewer's like and the total, as the server counts them. */
export type MobileLikeState = { liked: boolean; likeCount: number };

/**
 * The "Your record" card of a recorded challenge run, as it crosses the wire.
 * The server's projection holds `undefined` for a score it does not know;
 * JSON drops those keys, so here they are optional.
 */
export type MobileChallengeRecord = {
  status: "first" | "new-best" | "none";
  currentScore?: number;
  previousBestScore?: number;
  previousLastScore?: number;
  /** Current score minus last score; absent unless both are known. */
  diffFromLast?: number;
};

/** The player's own place on a leaderboard in one period. */
export type MobileLeaderboardPlacement = {
  period: LeaderboardPeriod;
  /** 1-based, numbered as the web's leaderboard numbers it (`RANK()`). */
  rank: number;
};

/**
 * What the web's result page shows of a recorded challenge run beyond its
 * score — the EXP card and the "Your record" card — plus where the run left
 * the player on its leaderboard. The server computes all of it, so the badge
 * rule and the history cut stay there and the app draws them as given.
 */
export type MobileChallengeResultSummary = {
  /** `null` when no EXP was granted or the grant was taken back. */
  exp: ExpInfo | null;
  record: MobileChallengeRecord;
  /** The registry menu (`square_colors`, …), for the link into My Records. */
  menuType: string;
  /** The board the run was ranked on, for the link to it on the web. */
  leaderboardKey: string;
  /**
   * The player's own place on that board per period, after this run. A
   * period the player has no place in is left out.
   */
  placements: MobileLeaderboardPlacement[];
};
