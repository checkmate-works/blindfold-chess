/**
 * Chunks (チャンク) as they cross the wire between the app and
 * `/api/mobile/v1/chunks/*`: the catalogue of piece-coordination patterns
 * members write, and the edit requests other members send while a chunk is
 * still open to suggestions.
 *
 * A chunk's title and description, and an edit request's three fields, are
 * text a member wrote. The server sends another member's only once its text
 * check passed the current text, only by an author the app can name, never
 * across a block and never one the viewer has an open report on; the
 * viewer's own comes back at once with `checked: false` (shown "In review").
 * The rules are in the module TSDoc of the server's
 * `apps/web/src/lib/mobile-api/chunks.ts`.
 */
import type { Square } from "@blindfold-chess/types";

import type { MobileLeaderboardPlayer, MobileSharedGameSummary } from "./index";

/** The most a chunk's title may hold, in characters once trimmed. */
export const CHUNK_TITLE_MAX_LENGTH = 255;
/** The most a chunk's slug may hold. */
export const CHUNK_SLUG_MAX_LENGTH = 50;
/** The most a chunk's description may hold, in characters once trimmed. */
export const CHUNK_DESCRIPTION_MAX_LENGTH = 5000;
/** The most an edit request's reason may hold, in characters once trimmed. */
export const CHUNK_EDIT_REQUEST_COMMENT_MAX_LENGTH = 2000;

/**
 * What a chunk's slug may be: lowercase letters, digits and single hyphens
 * between them (`rook-battery`). The slug is the chunk's address on the web
 * and the key of its comment thread.
 */
export const CHUNK_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * `draft`: the author is still asking for a better name or description, and
 * other members may send edit requests (shown as "Feedback wanted", never
 * as "draft": the chunk is already public). `published`: settled, and
 * locked against edits.
 */
export const MOBILE_CHUNK_STATUSES = ["draft", "published"] as const;
export type MobileChunkStatus = (typeof MOBILE_CHUNK_STATUSES)[number];

/** The list's filter (`?status=`): every chunk, or one status. */
export const MOBILE_CHUNK_FILTERS = ["all", ...MOBILE_CHUNK_STATUSES] as const;
export type MobileChunkFilter = (typeof MOBILE_CHUNK_FILTERS)[number];

/** What an author may ask for suggestions on while the chunk is a draft. */
export const MOBILE_CHUNK_FEEDBACK_TOPICS = ["title", "description"] as const;
export type MobileChunkFeedbackTopic =
  (typeof MOBILE_CHUNK_FEEDBACK_TOPICS)[number];

/** The four colours a mark on the board may have. */
export const MOBILE_ANNOTATION_COLORS = [
  "green",
  "red",
  "yellow",
  "blue",
] as const;
export type MobileAnnotationColor = (typeof MOBILE_ANNOTATION_COLORS)[number];

/**
 * The arrows and circles drawn over a chunk's board. The server sends only
 * marks it validated (squares on the board, a colour of the four), so the
 * app draws them as given. They hold no text.
 */
export type MobileBoardAnnotations = {
  arrows: { from: Square; to: Square; color: MobileAnnotationColor }[];
  circles: { square: Square; color: MobileAnnotationColor }[];
};

/** One chunk as a list shows it. */
export type MobileChunkSummary = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  /** The board that illustrates the pattern; it may hold no kings. */
  representativeFen: string;
  annotations: MobileBoardAnnotations;
  status: MobileChunkStatus;
  /** ISO 8601. */
  createdAt: string;
  likeCount: number;
  liked: boolean;
  /** `null` for the viewer's own chunk: the app names the viewer itself. */
  author: MobileLeaderboardPlayer | null;
  /** The viewer wrote it. */
  self: boolean;
  /**
   * The text check passed the current title and description. Always true
   * for another member's chunk; false on the viewer's own until the check
   * has judged it, during which other members are not sent it.
   */
  checked: boolean;
};

/** `GET /chunks`, `/chunks/mine`, `/chunks/liked`. */
export type MobileChunksPage = {
  chunks: MobileChunkSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/** A problem that links the chunk, among those the app offers the viewer. */
export type MobileChunkProblem = {
  id: string;
  kind: "puzzle" | "memoryPosition";
  title: string;
  fen: string;
};

/**
 * `GET /chunks/<slug>`: the chunk's page.
 *
 * `problems` and `games` are only those the app would show the viewer on
 * their own pages: a featured problem or the viewer's own, and a published
 * game under the rules of the list of published games.
 */
export type MobileChunkDetail = MobileChunkSummary & {
  /** What the author asks for suggestions on; empty once published. */
  feedbackTopics: MobileChunkFeedbackTopic[];
  problems: MobileChunkProblem[];
  games: MobileSharedGameSummary[];
  /**
   * The pending edit requests the viewer would be shown on
   * `GET /chunks/<slug>/edit-requests`: for the author, those of other
   * members; for anyone else, their own (0 or 1). Always 0 once published.
   */
  pendingEditRequestCount: number;
};

/**
 * `POST /chunks` (create) and `PATCH /chunks/<slug>` (edit a draft).
 *
 * The board's arrows and circles are not in it: the app cannot draw them
 * yet, and leaving them out keeps the ones drawn on the web.
 */
export type MobileChunkWriteRequest = {
  title: string;
  /** Required to create. On an edit, a different slug renames the draft. */
  slug?: string;
  description?: string | null;
  representativeFen: string;
  /** Left out, an edit keeps the topics it has. */
  feedbackTopics?: MobileChunkFeedbackTopic[];
  /** Create only: `published` skips the draft stage. Defaults to `draft`. */
  status?: MobileChunkStatus;
};

/** The answer to a create or an edit: where the chunk now is. */
export type MobileChunkWritten = { id: string; slug: string };

/** `GET /chunks/slug-availability?slug=`. */
export type MobileChunkSlugAvailability = { available: boolean };

/**
 * One edit request. The author of the chunk is sent other members' pending
 * requests; everyone else only their own.
 */
export type MobileChunkEditRequest = {
  id: string;
  /** `null` when the request leaves the title as it is. */
  proposedTitle: string | null;
  /** `null` when the request leaves the description as it is. */
  proposedDescription: string | null;
  /** Why the proposer suggests it. */
  comment: string | null;
  /** ISO 8601. */
  createdAt: string;
  /** `null` for the viewer's own request. */
  proposer: MobileLeaderboardPlayer | null;
  self: boolean;
  /** As {@link MobileChunkSummary.checked}, for the request's own text. */
  checked: boolean;
};

/** `GET /chunks/<slug>/edit-requests`. */
export type MobileChunkEditRequestsResponse = {
  /** The viewer wrote the chunk, and so accepts or rejects. */
  owner: boolean;
  requests: MobileChunkEditRequest[];
};

/** `POST /chunks/<slug>/edit-requests`: at least one of the two proposals. */
export type MobileChunkEditRequestSubmit = {
  proposedTitle?: string | null;
  proposedDescription?: string | null;
  comment?: string | null;
};

/** What `POST /chunks/<slug>/edit-requests/<id>/<action>` may be. */
export const MOBILE_CHUNK_EDIT_REQUEST_ACTIONS = [
  "accept",
  "reject",
  "withdraw",
] as const;
export type MobileChunkEditRequestAction =
  (typeof MOBILE_CHUNK_EDIT_REQUEST_ACTIONS)[number];
