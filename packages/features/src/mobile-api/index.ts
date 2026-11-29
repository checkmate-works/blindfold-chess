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
