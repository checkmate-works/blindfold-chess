import type { Locale, Side } from "@blindfold-chess/types";

import type { PlayerResult } from "../ai-game/types";
import type { LeaderboardPeriod } from "../challenge-records/leaderboard-page";
import type { ExpInfo } from "../exp/types";
import type {
  PositionDraftKind,
  PositionDraftReferenceReport,
  PositionDraftSolutionMove,
  PositionDraftSummary,
} from "../position-draft/types";
import type { PuzzleSolutionMove } from "../puzzle/types";
import type { StreakDisplay, StreakSettings } from "../streak/types";
import type { MobileChunkSummary } from "./chunks";
import { MOBILE_PROBLEM_KINDS, type MobileProblemKind } from "./problem-kinds";

export * from "./chunks";
export * from "./feed";
export * from "./problem-kinds";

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

/**
 * How many likes a featured problem's or an announcement's page carries, the
 * same for every viewer, so the heart under it shows its count from the first
 * frame rather than after a read of its own. Whether the viewer liked it is
 * not part of the page, which is read without a token: a signed-in app still
 * asks the like's own route for that (`MobileLikeState`).
 *
 * The server always sends it; it was added after the pages, so the app
 * treats it as optional and still reads an older server, then taking the
 * count from the like's route as before.
 */
export type MobileLikeCount = { likeCount?: number };

/**
 * When a puzzle's or a position-memory problem's content was last edited
 * (ISO 8601): the time of its newest recorded edit, or `null` when none is
 * recorded. The page shows the way to the edit history only with a time, so
 * that the history it opens is never empty.
 *
 * A player who solved the problem earlier reads here that it has changed
 * since. An edit made before edits were recorded leaves no time, as there is
 * nothing to show of it.
 *
 * The server always sends it; it was added after the pages, so the app
 * treats a missing one as `null`.
 */
export type MobileProblemEdits = { lastEditedAt?: string | null };

/** A featured puzzle's page: the row, the description and every answer line. */
export type MobilePuzzle = MobileTitledPositionSummary &
  MobileLikeCount &
  MobileProblemEdits & {
    description: string | null;
    solutions: PuzzleSolutionMove[][];
  };

/** A featured position-memory problem's page: the row plus the description. */
export type MobileMemoryPosition = MobileTitledPositionSummary &
  MobileLikeCount &
  MobileProblemEdits & {
    description: string | null;
  };

/** One of the viewer's own published problems as a row of their list draws it. */
export type MobileOwnProblemSummary = MobileTitledPositionSummary & {
  /** ISO 8601. */
  createdAt: string;
  likeCount: number;
  /** The comments on its page on the web that are not deleted. */
  commentCount: number;
};

/**
 * `GET /puzzles/mine?page=` and `GET /position-memory/mine?page=`: what the
 * viewer published of the kind, newest first, featured or not.
 */
export type MobileOwnProblemsPage = {
  problems: MobileOwnProblemSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/**
 * `GET /puzzles/liked?page=` and `GET /position-memory/liked?page=`: the
 * problems of the kind the viewer liked and the app may show them, the latest
 * like first.
 */
export type MobileLikedProblemsPage = {
  problems: MobileTitledPositionSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/**
 * The orders of the lists of what members submitted: newest, most liked,
 * latest commented on, as on the web's.
 */
export const MOBILE_PROBLEM_SORTS = ["new", "popular", "active"] as const;
export type MobileProblemSort = (typeof MOBILE_PROBLEM_SORTS)[number];

/** One problem as a row of the list of what members submitted draws it. */
export type MobileProblemCatalogItem = MobileTitledPositionSummary &
  MobileProblemAuthorResponse & {
    /** The beginning of the description; the problem's page has all of it. */
    description: string | null;
    /** ISO 8601. */
    createdAt: string;
    /**
     * Whether other members are shown it. False only on a problem of the
     * viewer's own whose text the check has not passed.
     */
    checked: boolean;
    likeCount: number;
    /** The viewer likes it. */
    liked: boolean;
    /** The comments on its page in the app. */
    commentCount: number;
  };

/**
 * `GET /puzzles/browse?sort=&page=` and
 * `GET /position-memory/browse?sort=&page=`: the problems of the kind that
 * members submitted and the app may show the viewer, for a registered member.
 */
export type MobileProblemCatalogPage = {
  problems: MobileProblemCatalogItem[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/** The kinds of liked content the app lists. */
export const MOBILE_LIKED_KINDS = [
  ...MOBILE_PROBLEM_KINDS,
  "sharedGame",
  "topicPost",
  "chunk",
] as const;
export type MobileLikedKind = (typeof MOBILE_LIKED_KINDS)[number];

/**
 * `GET /likes/latest`: the kind of the viewer's latest like among those the
 * app lists for them, or null when it lists none.
 */
export type MobileLatestLike = { kind: MobileLikedKind | null };

/** `GET /published-counts`: how many of each kind the viewer has published. */
export type MobilePublishedCounts = {
  puzzles: number;
  memoryPositions: number;
  games: number;
  /** The viewer's live chunks, of either status. Absent from an older server. */
  chunks?: number;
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

export type MobileAnnouncement = MobileLikeCount & {
  slug: string;
  title: string;
  /** Markdown, the same source the web's page renders. */
  content: string;
  /** ISO 8601. */
  publishedAt: string;
};

/**
 * The groups of notification kinds an app asks for with `?kinds=` on the
 * notification endpoints (list, unread count, mark read), comma-separated.
 * A request without the parameter is answered for `announcement` alone,
 * which is what an app from before member notifications understands: it
 * would drop the rows it cannot draw, but count them in the bell's dot with
 * nothing to clear it.
 *
 * - `announcement`: announcements the operators published with "send
 *   notification" on.
 * - `member`: what another member did to the player that the app can open
 *   (a follow, a like, a reply), outside a published game.
 * - `game`: what another member did to the player's published game or to
 *   their comment on one (the `game…` kinds of {@link MobileNotification}).
 *   A group of its own, not more `member` kinds, because an app from before
 *   the game comments asks for `member` and would count these rows in the
 *   bell's dot without drawing them.
 * - `topic`: what another member did to the player's post under a square
 *   or an opening, or to their reply under one, and a new post there by a
 *   member the player follows (the `post…` kinds and `followedPost`). A
 *   group of its own for the same reason: an app from before those screens
 *   could not open the rows.
 * - `chunk`: what another member did to the player's chunk, to their comment
 *   under one or to their edit request (the `chunk…` kinds). Its own group
 *   for the same reason as `game`.
 * - `problem`: what another member did to the player's problem or in the
 *   comments under a problem, theirs or one they commented on (the
 *   `problem…` kinds). Its own group for the same reason as `game`.
 * - `problemEditRequest`: a tag suggestion another member sent for the
 *   player's problem, and the acceptance of one the player sent (the
 *   `positionEditRequest…` kinds). A group of its own, not more `problem`
 *   kinds, because an app from before the suggestions asks for `problem`
 *   and would count these rows in the bell's dot without drawing them.
 */
export const MOBILE_NOTIFICATION_GROUPS = [
  "announcement",
  "member",
  "game",
  "topic",
  "chunk",
  "problem",
  "problemEditRequest",
] as const;
export type MobileNotificationGroup =
  (typeof MOBILE_NOTIFICATION_GROUPS)[number];

type MobileNotificationBase = {
  id: string;
  /** ISO 8601: when the notification was sent. */
  createdAt: string;
  read: boolean;
};

/**
 * One in-app notification the app shows, by kind. The web lists more types
 * (a fork, an edit request, a new post by someone followed, an AI review
 * result); those lead to pages the app does not have and are not sent. A
 * rank grant is announced in the app by its own rank-up sheet.
 *
 * Every kind but `announcement` names its `actor` the way a leaderboard row
 * names a player, with the same checks: the actor can be named (a public profile
 * with a username, not suspended), is not in a block relationship with the
 * viewer either way, and has an avatar only once it passed its check. A row
 * whose actor fails any of these is not sent at all, and not counted.
 *
 * - `announcement`: opens the announcement `slug`.
 * - `follow`: the actor followed the player; opens the actor's profile.
 * - `joinLike`: the actor liked the player's arrival card on the home feed;
 *   the card has no page, so it opens the actor's profile.
 * - `rankUpdateLike`: the actor liked the player's leaderboard rank-update
 *   card; opens that board (`module`, a practice registry module, and
 *   `leaderboardKey`).
 * - `commentLike` / `commentReply`: the actor liked, or replied to, the
 *   player's comment under the public announcement `slug`; opens it.
 *   `title` is the announcement's, in the reader's locale.
 * - `gameComment`: the actor commented on the player's published game;
 *   `gameCommentReply`: the actor replied to the player's comment on a
 *   published game; `gameCommentLike`: the actor liked that comment. Each
 *   opens the published game `gameId` at the move of the comment `commentId`
 *   (`ply`, `null` for a comment on the game as a whole); for the first two
 *   `commentId` is the actor's comment, for a like the player's own. Sent
 *   only while the game and the comment are ones the app would show the
 *   player (`GET /games/shared/[id]/comments`); the comment's text is not in
 *   the notification.
 * - `gameLike`: the actor liked the player's published game `gameId`; opens
 *   it.
 * - `postComment`: the actor replied in the thread of the player's post
 *   under a square or an opening; `postReply`: the actor replied to the
 *   player's reply there; `postLike`: the actor liked the player's post or
 *   reply; `followedPost`: a member the player follows wrote a post. Each
 *   opens the post `postId` (the top of the thread, also for a like on a
 *   reply) of the topic `topicKind` / `topicKey`. Sent only while that post,
 *   and for the first two the actor's reply, are ones the app would show
 *   the player; no text of either is in the notification.
 * - `chunkComment`: the actor commented on the player's chunk;
 *   `chunkCommentReply`: the actor replied to the player's comment under a
 *   chunk; `chunkCommentLike`: the actor liked that comment; `chunkLike`:
 *   the actor liked the player's chunk; `chunkEditRequest`: the actor sent
 *   an edit request for the player's chunk; `chunkEditRequestAccepted`: the
 *   actor accepted the player's edit request. Each opens the chunk `slug`
 *   (`chunkEditRequest`, its edit requests). Sent only while the chunk is
 *   one the app would show the player; `title` is the chunk's, and no
 *   comment's or request's text is in the notification.
 * - `problemComment`: the actor commented on the player's problem;
 *   `problemCommentReply`: the actor replied in the thread of the player's
 *   comment under a problem; `problemCommentLike`: the actor liked that
 *   comment; `problemLike`: the actor liked the player's problem. Each opens
 *   the problem `problemId`. Sent only while the problem, and the comment if
 *   there is one, are ones the app would show the player; `title` is the
 *   problem's, and no comment's text is in the notification.
 * - `positionEditRequest`: the actor suggested tags for the player's
 *   problem; `positionEditRequestAccepted`: the actor accepted the tags the
 *   player suggested. The first opens the problem's suggestions, the second
 *   the problem `problemId`. Sent only while the problem is one the app
 *   offers the player, and the first only while the suggestion is one the
 *   app lists to them; `title` is the problem's, and the suggestion's
 *   reason is not in the notification.
 *
 * The kinds about a comment in a topic's thread (`comment…`, `post…` and
 * `chunkComment…`) carry its id as `commentId`, so that the page opens on it:
 * the actor's comment, or for a like the player's own. It is absent where
 * the page itself is what the notification is about (a like on a post, a
 * followed member's new post, a like on a chunk, an edit request) and where
 * the comment is not known. It says which comment, not that the page has it:
 * the comment may be one the app does not show the player (deleted, not
 * checked yet, its author blocked).
 */
export type MobileNotification =
  | (MobileNotificationBase & {
      kind: "announcement";
      /** The announcement it opens (`GET /announcements/<slug>`). */
      slug: string;
      /** The announcement's title in the reader's locale, by the list's rule. */
      title: string;
    })
  | (MobileNotificationBase & {
      kind: "follow" | "joinLike";
      actor: MobileLeaderboardPlayer;
    })
  | (MobileNotificationBase & {
      kind: "rankUpdateLike";
      actor: MobileLeaderboardPlayer;
      module: string;
      leaderboardKey: string;
    })
  | (MobileNotificationBase & {
      kind: "commentLike" | "commentReply";
      actor: MobileLeaderboardPlayer;
      slug: string;
      title: string;
      /** The comment under the announcement it is about. */
      commentId?: string;
    })
  | (MobileNotificationBase & {
      kind: "gameComment" | "gameCommentReply" | "gameCommentLike";
      actor: MobileLeaderboardPlayer;
      /** The published game it opens (`GET /games/shared/<gameId>`). */
      gameId: string;
      /** The `game_comments` id the notification is about. */
      commentId: string;
      /** The comment's move, 0-based; `null` for the game as a whole. */
      ply: number | null;
    })
  | (MobileNotificationBase & {
      kind: "gameLike";
      actor: MobileLeaderboardPlayer;
      /** The published game it opens (`GET /games/shared/<gameId>`). */
      gameId: string;
    })
  | (MobileNotificationBase & {
      kind: "postComment" | "postReply" | "postLike" | "followedPost";
      actor: MobileLeaderboardPlayer;
      topicKind: MobileTopicKind;
      /** The square (`e4`) or the opening's slug. */
      topicKey: string;
      /** The top-level post it opens. */
      postId: string;
      /** The reply in the post's thread it is about. */
      commentId?: string;
    })
  | (MobileNotificationBase & {
      kind:
        | "chunkComment"
        | "chunkCommentReply"
        | "chunkCommentLike"
        | "chunkLike"
        | "chunkEditRequest"
        | "chunkEditRequestAccepted";
      actor: MobileLeaderboardPlayer;
      /** The chunk it opens (`GET /chunks/<slug>`). */
      slug: string;
      title: string;
      /** The comment under the chunk it is about (`chunkComment…` only). */
      commentId?: string;
    })
  | (MobileNotificationBase & {
      kind:
        | "problemComment"
        | "problemCommentReply"
        | "problemCommentLike"
        | "problemLike"
        | "positionEditRequest"
        | "positionEditRequestAccepted";
      actor: MobileLeaderboardPlayer;
      problemType: MobileProblemKind;
      /** The problem it opens (`GET /puzzles/<id>`, `/position-memory/<id>`). */
      problemId: string;
      title: string;
    });

export type MobileNotificationKind = MobileNotification["kind"];

export type MobileNotificationPage = {
  items: MobileNotification[];
  /** The page returned, 1-based; a page past the end is clamped to the last. */
  page: number;
  /** At least 1, so an empty list is one empty page. */
  totalPages: number;
  unreadCount: number;
};

/** `GET /notifications/unread-count` and `POST /notifications/read`. */
export type MobileUnreadNotificationCount = { unreadCount: number };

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

/*
 * The three bodies below were once written as anonymous objects by their
 * routes and read through hand-written types by the app, outside the rule
 * this module exists for. Responses whose server-side value still holds a
 * `Date` (the records dashboard and results, the activity calendar) are not
 * typed here: naming them would need a mapped type from `Date` to the ISO
 * string JSON turns it into.
 */

/**
 * `GET /me`: the signed-in account as the app needs it. The server always
 * sends every field; the app treats the later additions as optional so it
 * still reads an older server.
 */
export type MobileMeResponse = {
  userId: string;
  email: string | null;
  /** `null` until the user picks one; appearing on the leaderboards needs it. */
  username: string | null;
  /** The avatar's public URL; `null` for none. */
  avatarUrl: string | null;
  /** Opted out of the public leaderboards (scores are still recorded). */
  hiddenFromLeaderboard: boolean;
  /**
   * Who may see the user's web profile and their name on what they post:
   * `public`, or `private` (the profile page answers only its owner, and
   * the user is drawn as an anonymous author elsewhere). Set with
   * `POST /profile-visibility`. A plain string rather than a union: a value
   * added to the server later (such as followers-only) must reach an app
   * built before it as something it can recognise as unknown.
   */
  profileVisibility: string;
  banned: boolean;
  totalExp: number;
  /** The level `totalExp` gives on the shared curve. */
  level: number;
  /**
   * Highest dojo rank achieved (`5kyu` … `1dan`), or `null` for none. A plain
   * string rather than a rank-slug type: the app parses it itself and must
   * cope with a slug added to the server after the app was built.
   */
  highestRank: string | null;
};

/**
 * `POST /challenges/[id]/finish`: `pending` (send again after
 * `remainingMs`), a recorded run with the ranks it granted and its result
 * summary (`null` when the server could not read it — the run is recorded
 * either way), or a refusal with its code.
 */
export type MobileFinishResponse =
  | { status: "pending"; remainingMs: number }
  | {
      status: "done";
      success: true;
      grantedRanks: { slug: string }[];
      summary: MobileChallengeResultSummary | null;
    }
  | { status: "done"; success: false; error: string };

/** One of the signed-in user's own leaderboard positions. */
export type MobileOwnRank = {
  /** Registry module (`square_colors`, …). */
  module: string;
  /** The leaderboard within the module (`default`, `white`, `knight`, …). */
  key: string;
  /** 1-based. */
  rank: number;
};

/** One challenge leaderboard: a registry module and a key within it. */
export type MobileLeaderboardBoard = {
  /** Registry module (`square_colors`, …). */
  module: string;
  /** The leaderboard within the module (`default`, `white`, `knight`, …). */
  key: string;
};

/**
 * `GET /leaderboard/ranks`: the user's own place on every challenge board in
 * `period`. A board the user has no place on is left out of `ranks`.
 *
 * `boards` is every board there is, in display order, so the app can list
 * the ones the user has no place on without keeping its own copy of the
 * key table. It was added after `ranks`: an app built before it ignores it,
 * and the app treats it as optional so it still reads an older server.
 */
export type MobileLeaderboardRanksResponse = {
  period: LeaderboardPeriod;
  ranks: MobileOwnRank[];
  boards?: MobileLeaderboardBoard[];
  /**
   * The user's place in the Exp ranking in `period` (1-based, ranked as
   * `GET /leaderboard/exp` ranks), `null` when they have none. Added after
   * `boards`: absent from an older server, which the app draws as no place.
   */
  expRank?: number | null;
};

/**
 * Another member as a leaderboard row or a featured problem's author line
 * names them, and everything the app is sent about another member.
 *
 * The two names, and the avatar only when it passed the check an upload goes
 * through. Each passes a check when it is written (the username rule and
 * word filter at registration; the display-name checks wherever a display
 * name is saved; the image check before an avatar is stored), which is what
 * lets the app show them. An unchecked or flagged avatar and a linked account
 * name have no such check, so neither is sent: adding one shows a kind of
 * content in the app that nothing filters, which the app stores do not
 * accept of an app showing user-generated content. (A bio and a flair are
 * filtered, but a row has no use for them.)
 */
export type MobileLeaderboardPlayer = {
  /** What a report (`targetType: "user"`) and a block name the member by. */
  userId: string;
  username: string;
  /** `null` when the member set none; the row then shows the username. */
  displayName: string | null;
  /** The member's avatar, only when it passed the upload check; absent from an older server. */
  avatarUrl?: string | null;
};

/**
 * `GET /members/[username]`: another member's profile as the signed-in
 * viewer may see it, the app's counterpart of the web's `/u/[username]`
 * header. Read only by a registered member who is not suspended, like the
 * leaderboard rows; a member the viewer may not be shown (unknown, deleted,
 * private, suspended, or in a block relationship with the viewer either way)
 * is a 404 `notFound`, the same answer for every reason.
 *
 * Every field passes a check when it is written, and a field whose current
 * value has not passed is sent as `null`: the avatar only once the image
 * check passed it, the bio only once the text check passed its current
 * text, the flair only when it is one emoji of the allow-list. The country
 * is an ISO 3166-1 code and the rank is earned in the dojo, neither written
 * freely. Linked account names have no check and are not sent; nor is the
 * supporter badge, which the app does not draw.
 *
 * `self` is true when the viewer opened their own profile: the fields are
 * then sent as stored, checked or not, as the viewer's own content is
 * shown to them everywhere else.
 */
export type MobileMemberProfileResponse = {
  member: MobileLeaderboardPlayer & {
    /** Plain text; the app draws no Markdown and no links. */
    bio: string | null;
    /** One emoji. */
    flair: string | null;
    /** ISO 3166-1 alpha-2. */
    country: string | null;
    /** The highest belt held (a `RankSlug`), `null` for none. */
    rankSlug: string | null;
  };
  self: boolean;
  /**
   * The viewer follows this member; always false for `self`. The viewer's
   * own state, not something of the member's, so it sits beside `self`
   * rather than in `member`. Absent from a server older than the follow
   * routes: the app then draws no Follow button, since it cannot tell
   * which way a press would go.
   */
  following?: boolean;
};

/**
 * `POST /members/[username]/follow` follows the member and `DELETE`
 * unfollows, each idempotent: the request says which way it goes, so one
 * sent twice (a retry after a lost answer, a double tap) ends in the same
 * state instead of undoing itself, as a toggle would. `following` is the
 * state the server now holds.
 */
export type MobileFollowResult = { following: boolean };

/**
 * `GET /puzzles/[id]/author` and `GET /position-memory/[id]/author`: who
 * wrote a featured problem, as the signed-in member may see them. Read only
 * by a registered member, like the leaderboard rows, and apart from the
 * problem itself, which is public.
 */
export type MobileProblemAuthorResponse = {
  /**
   * `null` when there is no one to show: the account was deleted, the
   * profile is private, the author is suspended, the viewer and the author
   * are in a block relationship, or the viewer is the author (`self`).
   */
  author: MobileLeaderboardPlayer | null;
  /**
   * The viewer wrote the problem; the app names them from the account it
   * already holds.
   */
  self: boolean;
  /**
   * The pending tag suggestions on the problem that the viewer would be
   * listed (`GET …/edit-requests`): for the author, other members'; for
   * anyone else, their own, so 0 or 1. Sent by the author route only, and
   * absent from a server older than the suggestions.
   */
  pendingEditRequests?: number;
};

/**
 * The most a member's comment may hold, in characters once trimmed: one under
 * an announcement or on a published game, and any other post or reply on the
 * web. The server refuses a longer one; the forms stop at it.
 */
export const COMMENT_MAX_LENGTH = 2000;

/**
 * What of a post's attachments the app may be sent. Only values the server
 * has verified as chess data leave it: a position, and a game's starting
 * position and moves. Everything a member typed beside them (a position's
 * caption, a game's headers, comments and variations) is text no check has
 * judged, and images, videos and embedded games have no check at all, so
 * none of those is sent; `hasOther` says only that the post has more on the
 * web than the app shows.
 */
export type MobilePostAttachments = {
  /** An attached position: a FEN the server parsed as a legal position. */
  position?: { fen: string };
  /**
   * An attached game: the position it starts from (`null` for the standard
   * one) and its main line in SAN, replayed and found legal by the server.
   */
  game?: { startingFen: string | null; moves: string[] };
  /** The post has an attachment the app is not sent (see the type's note). */
  hasOther: boolean;
};

/**
 * One comment on a topic (a post or a reply of `topic_posts`), as the
 * signed-in member may see it: the comments under an announcement, and
 * those of every other topic the app comes to show. Of its attachments only
 * {@link MobilePostAttachments} is sent.
 */
export type MobileTopicComment = {
  /** The `topic_posts` id: what a report (`targetType: "topic_post"`) and a like name. */
  id: string;
  /** The top-level comment this is a reply under; `null` for a top-level comment. */
  threadId: string | null;
  /** Plain text. Never Markdown; the app draws it as written. */
  body: string;
  /** ISO 8601. */
  createdAt: string;
  /** The comment was changed after it was posted. */
  edited: boolean;
  /** `null` exactly when `self` is true. */
  author: MobileLeaderboardPlayer | null;
  /** The viewer wrote the comment; the app names them from the account it already holds. */
  self: boolean;
  /** Absent from a server older than likes on comments; read as 0. */
  likeCount?: number;
  /** The viewer's own like. Absent from an older server; read as false. */
  liked?: boolean;
  /**
   * The text check has passed the current body. Always true for another
   * member's comment; false on the viewer's own until the check passes it,
   * which is when others see it. Absent from an older server; read as true.
   */
  checked?: boolean;
  /** Absent when the comment has no attachment, and from an older server. */
  attachments?: MobilePostAttachments;
  /**
   * The author marked the comment as giving a puzzle's solution away: its
   * text and attachments are drawn covered until the reader asks for them.
   * Only ever sent for a puzzle's comments; absent means false.
   */
  spoiler?: boolean;
};

/** One comment under an announcement: a {@link MobileTopicComment}. */
export type MobileAnnouncementComment = MobileTopicComment;

/** `PATCH` of one topic comment: the author's edit of its text. */
export type MobileTopicCommentEditRequest = {
  body: string;
  /** On a puzzle's comment, the new {@link MobileTopicComment.spoiler}; absent leaves it. */
  spoiler?: boolean;
};

/**
 * The comments of one topic (`GET /announcements/[slug]/comments`, and the
 * same route of every other topic). Top-level comments oldest first, each
 * followed by its replies oldest first.
 */
export type MobileTopicCommentsResponse = {
  comments: MobileTopicComment[];
};

/**
 * A comment of the signed-in member on a topic
 * (`POST /announcements/[slug]/comments`, and the same route of every other
 * topic): text only, as on the web's form without an attachment.
 */
export type MobileTopicCommentRequest = {
  /** Plain text, at most {@link COMMENT_MAX_LENGTH} characters once trimmed. */
  body: string;
  /**
   * The comment answered, for a reply; absent for a new top-level comment.
   * `threadId` is the top-level comment of its thread (the answered
   * comment's own id when it is top-level), `commentId` the comment itself.
   */
  replyTo?: { threadId: string; commentId: string };
  /** On a puzzle's comment, {@link MobileTopicComment.spoiler}; ignored elsewhere. */
  spoiler?: boolean;
};

/** The 201 answer to {@link MobileTopicCommentRequest}. */
export type MobileTopicCommentCreated = {
  /** The new comment's `topic_posts` id. */
  id: string;
};

/** The announcement routes' names for the topic comment types. */
export type MobileAnnouncementCommentsResponse = MobileTopicCommentsResponse;
export type MobileAnnouncementCommentRequest = MobileTopicCommentRequest;
export type MobileAnnouncementCommentCreated = MobileTopicCommentCreated;

/**
 * The kinds of topic whose posts the app shows, as the segment of their
 * routes (`/topics/squares/e4/posts`): a square of the board and an opening.
 */
export const MOBILE_TOPIC_KINDS = ["squares", "openings"] as const;
export type MobileTopicKind = (typeof MOBILE_TOPIC_KINDS)[number];

/** Who may reply in a post's thread, chosen by its author when it is written. */
export const MOBILE_REPLY_PERMISSIONS = [
  "everyone",
  "followers",
  "nobody",
] as const;
export type MobileReplyPermission = (typeof MOBILE_REPLY_PERMISSIONS)[number];

/** The orders of a topic's post list: newest, most liked, latest replied to. */
export const MOBILE_TOPIC_POST_SORTS = ["new", "popular", "active"] as const;
export type MobileTopicPostSort = (typeof MOBILE_TOPIC_POST_SORTS)[number];

/**
 * How the author of a post under an opening rates it, each 1 (lowest) to 5
 * or `null` when not given: how much they like playing it, and how well
 * they know it.
 */
export type MobileOpeningRating = {
  preference: number | null;
  proficiency: number | null;
};

/**
 * A top-level post under a square or an opening, as the signed-in member
 * may see it: a {@link MobileTopicComment} of no thread, under the same
 * rules (its text passed the check unless it is the viewer's own, its
 * author can be named, no block, no open report of the viewer's).
 */
export type MobileTopicPost = Omit<MobileTopicComment, "threadId"> & {
  topicKind: MobileTopicKind;
  /** The square (`e4`) or the opening's slug. */
  topicKey: string;
  /** The opening's name in the request's locale; `null` for a square. */
  topicName: string | null;
  /**
   * The live replies in its thread whose text passed the check. Counted
   * once for everyone, so it can differ by a few from the replies the
   * viewer is sent (it includes a blocked member's, and leaves out the
   * viewer's own that still wait for the check).
   */
  replyCount: number;
  replyPermission: MobileReplyPermission;
  /** Only on a post under an opening whose author gave one. */
  rating?: MobileOpeningRating;
};

/** A page of posts, in the order the route says (`?page=` 1-based). */
export type MobileTopicPostsPage = {
  posts: MobileTopicPost[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/**
 * `GET /topics/[kind]/[key]/posts`: a page of the topic's posts, and
 * whether the viewer may write one now (an opening takes a limited number
 * of posts per member in a period; a square is always `true`).
 */
export type MobileTopicPostsResponse = MobileTopicPostsPage & {
  canPost: boolean;
};

/**
 * `GET /topics/[kind]/[key]/posts/[postId]`: one post, and whether the
 * viewer may reply in its thread (its author's {@link MobileReplyPermission}
 * applied to the viewer). The replies are the thread's comments
 * (`…/posts/[postId]/comments`, a {@link MobileTopicCommentsResponse}).
 */
export type MobileTopicPostDetail = {
  post: MobileTopicPost;
  canReply: boolean;
};

/**
 * `POST /topics/[kind]/[key]/posts`: a new post of the signed-in member,
 * text only. Under an opening the body may be empty when a rating is given.
 */
export type MobileTopicPostRequest = {
  body: string;
  replyPermission: MobileReplyPermission;
  /** Under an opening only; ignored for a square. */
  rating?: { preference?: number | null; proficiency?: number | null };
};

/** The groups the opening list is filtered by, from the ECO code. */
export const MOBILE_OPENING_CATEGORIES = [
  "open",
  "semi-open",
  "closed",
  "indian",
  "flank",
  "other",
] as const;
export type MobileOpeningCategory = (typeof MOBILE_OPENING_CATEGORIES)[number];

/** One opening of the operator's list: no member's content. */
export type MobileOpening = {
  slug: string;
  /** In the request's locale where the name is translated, else English. */
  name: string;
  ecoCode: string;
  category: MobileOpeningCategory;
  /** The moves that reach it, as PGN move text (`1. e4 e5 2. Nf3`). */
  pgn: string;
  /** The position after those moves. */
  fen: string;
  /** Where the first move lands (`e4`). */
  firstMoveSquare: string;
  /** The opening this is a variation of, or `null`. */
  parentSlug: string | null;
};

/** `GET /topics/openings?locale=`: every opening, in the operator's order. Public. */
export type MobileOpeningsResponse = { openings: MobileOpening[] };

/** One row of a challenge leaderboard. */
export type MobileLeaderboardEntry = {
  /** 1-based over the whole board, shared by ties (`RANK()`). */
  rank: number;
  score: number;
  incorrectAnswers: number;
  /** Seconds. */
  timeTaken: number;
  /**
   * `null` for a member whose profile is private: the row keeps its rank
   * and score and is drawn anonymous, and carries no id, since there is
   * nothing on it to report or block. Also `null` on the viewer's own row
   * (`self`), which the app labels from the account it already holds.
   */
  player: MobileLeaderboardPlayer | null;
  /** The row is the signed-in member's own. */
  self: boolean;
};

/**
 * `GET /leaderboard/entries?module=&key=&period=&page=`: one page of a
 * challenge leaderboard as the signed-in member sees it.
 *
 * Members the viewer has blocked, and members who blocked the viewer, are
 * left out of `entries`. Ranks stay the board's own and `totalCount` still
 * counts everyone, so a page can hold fewer than `pageSize` rows: ask for
 * the next page while `page * pageSize < totalCount`, not while a page
 * comes back full.
 */
export type MobileLeaderboardPageResponse = {
  period: LeaderboardPeriod;
  module: string;
  key: string;
  page: number;
  pageSize: number;
  totalCount: number;
  entries: MobileLeaderboardEntry[];
  /**
   * The viewer's own row when it is not among `entries`; `null` when it is,
   * or when the viewer has no place on this board.
   */
  viewerEntry: MobileLeaderboardEntry | null;
  /** The viewer opted out of the leaderboards, so they have no row. */
  viewerHidden: boolean;
};

/** One row of the Exp ranking. */
export type MobileExpLeaderboardEntry = {
  /** 1-based over the whole ranking, shared by equal Exp (1, 2, 2, 4). */
  rank: number;
  /** Exp earned in the period: all of it for `all-time`. */
  totalExp: number;
  /** The level of the member's cumulative Exp, whatever the period. */
  level: number;
  /**
   * `null` for a member whose profile is private, and on the viewer's own
   * row (`self`), as on {@link MobileLeaderboardEntry}.
   */
  player: MobileLeaderboardPlayer | null;
  /** The row is the signed-in member's own. */
  self: boolean;
};

/**
 * `GET /leaderboard/exp?period=&page=`: one page of the Exp ranking as the
 * signed-in member sees it. The ranking is the web's: its top 50 for the
 * period. As on a challenge board, members in a block relationship with the
 * viewer are left out of `entries` while ranks and `totalCount` stay the
 * ranking's own, so ask for the next page while `page * pageSize <
 * totalCount`.
 */
export type MobileExpLeaderboardPageResponse = {
  period: LeaderboardPeriod;
  page: number;
  pageSize: number;
  totalCount: number;
  entries: MobileExpLeaderboardEntry[];
  /**
   * The viewer's own row when it is not among this page's `entries`: from
   * the listed 50 when they are on another page, else ranked over every
   * member. `null` when it is among `entries`, or the viewer earned no Exp
   * in the period.
   */
  viewerEntry: MobileExpLeaderboardEntry | null;
  /** The viewer opted out of the leaderboards, so they have no row. */
  viewerHidden: boolean;
};

/** A member the signed-in member has blocked. */
export type MobileBlockedPlayer = {
  userId: string;
  /** `null` once the account is deleted or its profile made private. */
  username: string | null;
  displayName: string | null;
  /** ISO 8601. */
  blockedAt: string;
};

/** `GET /blocks`: the members the signed-in member has blocked, newest first. */
export type MobileBlocksResponse = { blocks: MobileBlockedPlayer[] };

/** `POST /blocks`. Blocking someone already blocked succeeds and changes nothing. */
export type MobileBlockRequest = { userId: string };

/** The answer to `POST /blocks` (`true`) and `DELETE /blocks/<userId>` (`false`). */
export type MobileBlockResult = { blocked: boolean };

/** Why a member reports something, in the order the report forms list them. */
export const REPORT_REASONS = [
  "spam",
  "harassment",
  "hate",
  "sexual",
  "violence",
  "privacy",
  /** The catch-all; the details explain it. */
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** The most a report's free-text details may hold, in characters once trimmed. */
export const REPORT_DETAILS_MAX_LENGTH = 1000;

/**
 * What is wrong with a report's details, or `null`: `other` needs them, and
 * none may be longer than {@link REPORT_DETAILS_MAX_LENGTH}. The server
 * decides by it; a form that asks first can say so without a round trip and
 * without cutting the text the member wrote.
 *
 * @param details - The details as they would be stored: trimmed, and `null`
 *   when nothing is left.
 */
export function reportDetailsProblem(
  reason: ReportReason,
  details: string | null,
): "detailsRequired" | "detailsTooLong" | null {
  if (details === null) return reason === "other" ? "detailsRequired" : null;
  return details.length > REPORT_DETAILS_MAX_LENGTH ? "detailsTooLong" : null;
}

/**
 * `POST /api/mobile/v1/reports`: report another member's content or profile
 * to the moderators. The route and the web report page call the same core,
 * so the app can add its report screen without server work. The target types
 * are spelled out here rather than imported because this package cannot
 * depend on the web app; the web side checks at the type level that its
 * `REPORT_TARGET_TYPES` matches this union exactly.
 */
export type MobileReportRequest = {
  targetType:
    | "topic_post"
    | "game_comment"
    | "user"
    | "chunk"
    | "position"
    | "game"
    | "article"
    | "chunk_edit_request"
    | "position_edit_request";
  targetId: string;
  reason: ReportReason;
  /**
   * Free text for the moderators, at most {@link REPORT_DETAILS_MAX_LENGTH}
   * characters.
   */
  details?: string;
};

/**
 * A successful report. `alreadyReported` is true when the same member had
 * already reported the same content (or still has an open report on the
 * target): no row is added, and the screen shows the same confirmation.
 */
export type MobileReportResult = { success: true; alreadyReported: boolean };

/** `GET /api/mobile/v1/terms-acceptance`: the terms version to show, and whether the member has accepted it. */
export type MobileTermsAcceptance = {
  currentVersion: string;
  accepted: boolean;
};

/**
 * `POST /api/mobile/v1/terms-acceptance`. `termsVersion` is the version the
 * app showed, echoed back from the GET; the server records nothing if it is
 * no longer the current one, so a member never accepts a text they did not see.
 */
export type MobileTermsAcceptanceRequest = { termsVersion: string };

/**
 * `POST /api/mobile/v1/puzzles/results`: a puzzle solved by the signed-in
 * user. The route records a count it cannot read as 0 and still answers
 * success, so a field named differently on the two sides fails silently.
 */
export type MobilePuzzleResultRequest = {
  playerMoveCount: number;
  incorrectAttempts: number;
  peekCount: number;
};

/**
 * `POST /api/mobile/v1/position-memory/results`: a run finished on one of the
 * problems the app offers. Counts are read as in
 * {@link MobilePuzzleResultRequest}.
 */
export type MobilePositionMemoryResultRequest = {
  positionId: string;
  correctCount: number;
  mistakes: number;
};

/**
 * `GET /streak`: the streak counted up to the day the device's time zone
 * (`X-Time-Zone`) is in, or `null` when the member turned the streak off.
 */
export type MobileStreakResponse = { streak: StreakDisplay };

/** `GET /streak/settings`, and the answer to `POST /streak/settings`. */
export type MobileStreakSettingsResponse = StreakSettings;

/**
 * `POST /streak/settings`: either part may be left out. Turning the reminder
 * on sends the time (`HH:MM` on the 15-minute grid) and the device's time
 * zone; turning it off keeps both on the server for next time.
 */
export type MobileStreakSettingsUpdate = {
  displayEnabled?: boolean;
  reminder?:
    { enabled: false } | { enabled: true; time: string; timeZone: string };
};

/**
 * `POST /push-tokens` registers this device (or refreshes it); `DELETE
 * /push-tokens` with `{ token }` forgets it, before signing out.
 */
export type MobilePushTokenRegistration = {
  token: string;
  platform: "ios" | "android";
  /** The app's language; pushes to this device are written in it. */
  locale: Locale;
};

/** One row of the position-draft list. */
export type MobilePositionDraftSummary = PositionDraftSummary;

/**
 * The member's position drafts, with how many one member may keep, so the
 * app can say when the list is full.
 */
export type MobilePositionDraftListResponse = {
  drafts: MobilePositionDraftSummary[];
  limit: number;
};

/**
 * One position draft, and the `current` of a conflict. `payload` is
 * the stored value as is, under `payloadVersion`: the app reads it with
 * `readPositionDraftPayload`, which migrates an older version and reports a
 * newer one as unreadable. `references` is `null` for a row the server could
 * not read either, since its tags and fork source are unknown.
 */
export type MobilePositionDraft = {
  id: string;
  kind: PositionDraftKind;
  revision: number;
  payloadVersion: number;
  payload: unknown;
  /** ISO 8601. */
  updatedAt: string;
  references: PositionDraftReferenceReport | null;
};

/**
 * Starts a position draft. The app chooses the draft's `id` (a UUID) and sends
 * it again after a request without an answer; a draft that already exists is
 * then answered with 409 `draftExists` and left as it is, to be saved into on
 * top of revision 1. App versions that send no `id` are given one.
 */
export type MobilePositionDraftCreateRequest = {
  id?: string;
  kind: PositionDraftKind;
  payload: unknown;
};

/**
 * Saves a position draft on top of `baseRevision`, the revision
 * the edit started from. A stale base is answered with
 * `MobilePositionDraftConflict`.
 */
export type MobilePositionDraftSaveRequest = {
  baseRevision: number;
  payload: unknown;
};

/** The answer to a successful create or save. */
export type MobilePositionDraftSaveResponse = {
  id: string;
  revision: number;
  /** ISO 8601. */
  updatedAt: string;
};

/**
 * A save or publish refused because the draft changed elsewhere since
 * `baseRevision`; `current` is the server's copy, for the user to choose.
 */
export type MobilePositionDraftConflict = {
  error: "draftConflict";
  current: MobilePositionDraft;
};

/** Publishes a position draft as it is at `baseRevision`. */
export type MobilePositionDraftPublishRequest = {
  kind: PositionDraftKind;
  baseRevision: number;
};

/** The answer to a publish: the new puzzle or position-memory problem. */
export type MobilePositionDraftPublishResponse = {
  positionId: string;
  kind: PositionDraftKind;
};

/**
 * What the author's edit of a published problem starts from
 * (`GET …/[id]/edit`). `description` is `""` when there is none, `solution`
 * is empty for a position-memory problem, and the tag ids are only those that
 * can be attached now.
 */
export type MobileProblemEditSource = {
  id: string;
  fen: string;
  title: string;
  description: string;
  /** A move without a note has `note: ""`. */
  solution: PositionDraftSolutionMove[];
  themeIds: string[];
  chunkIds: string[];
};

/**
 * The author's edit of a published problem (`PATCH …/[id]`). A tag list left
 * out is left as it is on the server; one that is sent replaces the whole list.
 */
export type MobileProblemUpdateRequest = {
  fen: string;
  title: string;
  description: string;
  /** Required for a puzzle; not read for a position-memory problem. */
  solution?: PositionDraftSolutionMove[];
  themeIds?: string[];
  chunkIds?: string[];
};

/** The answer to an edit: the problem that was updated. */
export type MobileProblemUpdated = { id: string };

/**
 * One theme a puzzle can be tagged with: a term of the operator's glossary,
 * `label` and `definition` in the language asked for. `label` is the English
 * term and `definition` is `null` where that language has none.
 */
export type MobilePositionTheme = {
  id: string;
  slug: string;
  label: string;
  /** The glossary's category, under which the picker groups the themes. */
  category: string;
  definition: string | null;
};

/**
 * `GET /position-tags`: what the puzzle form's tag picker shows. `themes` is
 * every theme there is. `chunks` is only those of the requested `chunkIds`
 * the viewer may be shown, in the order requested, so the form can draw the
 * chunks a draft already holds; an id that may not be shown is absent. The
 * chunks to choose from are `GET /chunks`, page by page.
 */
export type MobilePositionTagsResponse = {
  themes: MobilePositionTheme[];
  chunks: MobileChunkSummary[];
};

/**
 * One suggestion of tags to add to a puzzle or a position-memory problem.
 * The problem's author is sent other members' pending suggestions; everyone
 * else only their own.
 */
export type MobilePositionEditRequest = {
  id: string;
  /** The proposed themes the problem does not have yet. */
  themes: MobilePositionTheme[];
  /**
   * The proposed chunks the problem does not have yet, of those the viewer
   * may be shown.
   */
  chunks: MobileChunkSummary[];
  /**
   * How many more tags the suggestion would add that the app cannot name
   * for this viewer: a chunk they may not be shown or that was deleted, a
   * theme that left the glossary. Accepting adds the ones that still exist.
   */
  hiddenTagCount: number;
  /** Why the proposer suggests it. */
  comment: string | null;
  /** ISO 8601. */
  createdAt: string;
  /** `null` for the viewer's own suggestion. */
  proposer: MobileLeaderboardPlayer | null;
  self: boolean;
  /**
   * Whether the author is shown it. False only on the viewer's own
   * suggestion whose comment the text check has not passed.
   */
  checked: boolean;
};

/**
 * `GET /puzzles/<id>/edit-requests` and
 * `GET /position-memory/<id>/edit-requests` (`?locale=` for the themes'
 * language).
 */
export type MobilePositionEditRequestsResponse = {
  /** The viewer wrote the problem, and so accepts or rejects. */
  owner: boolean;
  /** The tags the problem has now. */
  currentThemes: MobilePositionTheme[];
  /** Of the problem's chunks, those the viewer may be shown. */
  currentChunks: MobileChunkSummary[];
  requests: MobilePositionEditRequest[];
};

/**
 * `POST /puzzles/<id>/edit-requests` and
 * `POST /position-memory/<id>/edit-requests`: the tags to add, at least one
 * of which the problem does not have yet.
 */
export type MobilePositionEditRequestSubmit = {
  proposedThemeIds: string[];
  proposedChunkIds: string[];
  comment?: string | null;
};

/** The most characters the reason of a tag suggestion may hold, once trimmed. */
export const POSITION_EDIT_REQUEST_COMMENT_MAX_LENGTH = 2000;

/** What `POST …/edit-requests/<id>/<action>` may be. */
export const MOBILE_POSITION_EDIT_REQUEST_ACTIONS = [
  "accept",
  "reject",
  "withdraw",
] as const;
export type MobilePositionEditRequestAction =
  (typeof MOBILE_POSITION_EDIT_REQUEST_ACTIONS)[number];

/**
 * The most a published game's title and description may hold, in characters
 * once trimmed. The server refuses a longer one; the forms stop at it.
 */
export const SHARED_GAME_TITLE_MAX_LENGTH = 120;
export const SHARED_GAME_DESCRIPTION_MAX_LENGTH = 2000;

/** The orders of `GET /games/shared`, the web gallery's own. */
export const MOBILE_SHARED_GAMES_SORTS = ["new", "clean", "strong"] as const;
export type MobileSharedGamesSort = (typeof MOBILE_SHARED_GAMES_SORTS)[number];

/** One published game in a list. */
export type MobileSharedGameSummary = {
  /** The `games` id: what a report (`targetType: "game"`) and a like name. */
  id: string;
  /** Plain text, as is `description`. */
  title: string;
  description: string | null;
  /** ISO 8601. */
  createdAt: string;
  playerColor: Side;
  result: PlayerResult;
  engineKind: string;
  /** The opponent's approximate Elo, comparable across engines. */
  engineElo: number;
  /** Plies of the whole game, the `setupPlies` first ones included. */
  moveCount: number;
  /**
   * How many of the game's first moves were set up (an opening line, a pasted
   * PGN), not played by the player; null when none were recorded. A list that
   * shows how many moves were played subtracts them from `moveCount`, whose
   * meaning stays the whole game: a released app draws it as it is, and
   * narrowing it would silently change the number there.
   */
  setupPlies: number | null;
  /** 0–100, the share of the player's moves made without aid; null when unrecorded. */
  cleanRate: number | null;
  /** The deepest named opening, in the requested locale; null when none. */
  openingName: string | null;
  likeCount: number;
  liked: boolean;
  /** `null` exactly when `self` is true. */
  author: MobileLeaderboardPlayer | null;
  /** The viewer published the game. */
  self: boolean;
  /**
   * The text check has passed the current title and description. Always true
   * for another member's game (an unchecked one is not sent); false on the
   * viewer's own until the check passes it, which is when others see it.
   */
  checked: boolean;
  /**
   * Comments that passed the text check and are not deleted. Counted once for
   * everyone, not per viewer. Absent from a server that predates comments.
   */
  commentCount?: number;
  /**
   * The position the game started at, which its card's board shows; `null`
   * for the standard one. Absent from a server that predates the board.
   */
  startingFen?: string | null;
  /**
   * The start-of-game blindfold settings as stored, which the board is drawn
   * with; absent for a game that has none, or from an older server. The app
   * validates them (`normalizePlaySettings`).
   */
  playSettings?: unknown;
  /** The ECO code of `openingName`; absent with none, or from an older server. */
  openingEcoCode?: string;
};

/**
 * `GET /games/shared?sort=&page=&locale=`, `GET /games/shared/mine?page=&locale=`
 * and `GET /members/[username]/games?page=&locale=` (one member's, newest first;
 * 404 `notFound` for a member the viewer may not be shown, as on their profile).
 */
export type MobileSharedGamesPage = {
  games: MobileSharedGameSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/** `GET /games/shared/[id]?locale=`. */
export type MobileSharedGameDetail = MobileSharedGameSummary & {
  moves: string[];
  startingFen: string | null;
  /** The records below are validated where the app reads them. */
  operationLogs: unknown[] | null;
  operationTotals: unknown | null;
  playSettings: unknown | null;
  playSettingsLog: unknown[] | null;
};

/** `POST /games/shared`. */
export type MobilePublishGameRequest = {
  title: string;
  description?: string | null;
  moves: string[];
  startingFen?: string | null;
  /**
   * How many of the first `moves` were already on the board before the game
   * began (a game started from an opening or a PGN). The player did not play
   * them, so no operation log belongs to them. Missing or out of range counts
   * as 0.
   */
  setupPlies?: number | null;
  playerColor: Side;
  result: PlayerResult;
  /** The app plays Stockfish only. */
  engine: { kind: "stockfish"; skillLevel: number };
  operationLogs?: unknown[] | null;
  operationTotals?: unknown | null;
  playSettings?: unknown | null;
  playSettingsLog?: unknown[] | null;
};

/** 201. `grantedRanks` are rank slugs, lowest first; empty when none. */
export type MobilePublishGameResponse = { id: string; grantedRanks: string[] };

/** `PATCH /games/shared/[id]`: the owner's edit of the text. */
export type MobileUpdateSharedGameRequest = {
  title: string;
  description?: string | null;
};

/** One comment on a published game, as the signed-in member may see it. */
export type MobileGameComment = {
  /** The `game_comments` id: what a report (`targetType: "game_comment"`) and a like name. */
  id: string;
  /** 0-based index of the move it is about; `null` for the game as a whole. A reply has its parent's. */
  ply: number | null;
  /** The comment this one answers; `null` for a top-level comment. */
  parentId: string | null;
  /** The top-level comment of its thread; `null` for a top-level comment. */
  threadId: string | null;
  /** Plain text. Never Markdown; the app draws it as written. */
  body: string;
  /** ISO 8601. */
  createdAt: string;
  edited: boolean;
  likeCount: number;
  liked: boolean;
  /** `null` exactly when `self` is true. */
  author: MobileLeaderboardPlayer | null;
  self: boolean;
  /**
   * The text check has passed the current body. Always true for another
   * member's comment; false on the viewer's own until the check passes it,
   * which is when others see it.
   */
  checked: boolean;
};

/** `GET /games/shared/[id]/comments`: oldest first within a thread, threads oldest first. */
export type MobileGameCommentsResponse = { comments: MobileGameComment[] };

/** `POST /games/shared/[id]/comments`. `ply` is ignored for a reply. */
export type MobileGameCommentCreateRequest = {
  body: string;
  ply?: number | null;
  parentId?: string | null;
};

/** 201: the comment as the viewer now sees it (`self: true`, `checked: false`). */
export type MobileGameCommentCreateResponse = { comment: MobileGameComment };

/** `PATCH /games/shared/[id]/comments/[commentId]`. */
export type MobileGameCommentEditRequest = { body: string };

/**
 * Running text of an article body sent as a block tree
 * ({@link MobileArticleBlock}). A line break inside a paragraph is a `text`
 * node holding `"\n"`.
 *
 * A `link` is only ever in an editorial article's body: the server drops the
 * link mark from a member article and sends its words as `text`, so the app
 * is never handed an address a member wrote.
 */
export type MobileArticleInline =
  | { type: "text"; text: string }
  | { type: "bold" | "italic" | "strike"; children: MobileArticleInline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: MobileArticleInline[] };

/** One item of a `list` block: its first line, then whatever follows it (more paragraphs, a nested list). */
export type MobileArticleListItem = {
  inline: MobileArticleInline[];
  children: MobileArticleBlock[];
};

/**
 * One block of an article body the server converted from the editor's
 * document (Tiptap JSON). The shapes the app's Markdown parser also produces
 * (`heading` to `image`) are the same as its own, so one renderer draws both.
 *
 * @design A tree, not Markdown text
 * A member's words stay data: text such as `[x](https://…)` typed into an
 * article is a `text` node here, whereas in a Markdown string it would be
 * markup again unless every such character were escaped for the app's parser.
 *
 * @design What a member article's tree never holds
 * - `image`: an uploaded image has no content check, so the server sends
 *   `omitted` (`kind: "image"`) in its place and no address.
 * - `embed`: a video or post a member embedded is unchecked content of
 *   another site; it becomes `omitted` (`kind: "embed"`).
 * - `link` ({@link MobileArticleInline}).
 * The app says in place of an `omitted` block that something was left out.
 *
 * @design Kinds added later
 * The app skips a block or inline node whose `type` it does not know, so a
 * new kind can be sent to builds that predate it. The server does the same
 * with editor nodes it does not know: it keeps their children and drops the
 * rest.
 */
export type MobileArticleBlock =
  | { type: "heading"; level: number; inline: MobileArticleInline[] }
  | { type: "paragraph"; inline: MobileArticleInline[] }
  | {
      type: "list";
      ordered: boolean;
      start: number;
      items: MobileArticleListItem[];
    }
  | { type: "quote"; blocks: MobileArticleBlock[] }
  | { type: "rule" }
  | { type: "code"; text: string }
  /** Editorial only. `src` is an absolute URL or a path on the web app. */
  | { type: "image"; alt: string; src: string }
  /** Editorial only: a video or post the app opens on its own site, by `url`. */
  | { type: "embed"; provider: "youtube" | "x"; url: string }
  | { type: "omitted"; kind: "image" | "embed" };

/**
 * An article's body in the form it is stored in: Markdown source for the
 * older editorial articles (the same source the web renders, read by the
 * app's own parser as an announcement's is), or the block tree converted
 * from the editor's document. A member article is always `blocks`.
 */
export type MobileArticleBody =
  | { format: "markdown"; source: string }
  | { format: "blocks"; blocks: MobileArticleBlock[] };

/** One editorial article as the list draws it. */
export type MobileArticleSummary = {
  slug: string;
  title: string;
  /** ISO 8601. Always set: an article without it is not published. */
  publishedAt: string;
  pinned: boolean;
};

/**
 * `GET /articles?page=&locale=`: one page of the editorial articles, pinned
 * first then newest first, each slug once in the reader's language when it
 * has that version, else in English, else in whichever it was written.
 * Public. Member articles are never listed here, as on the web's `/articles`.
 */
export type MobileArticlePage = {
  items: MobileArticleSummary[];
  /** The page returned, 1-based; a page past the end is clamped to the last. */
  page: number;
  /** At least 1, so an empty list is one empty page. */
  totalPages: number;
};

/**
 * `GET /articles/[slug]?locale=`: one editorial article. Public.
 *
 * A slug that names a published member article answers 403
 * `memberArticle` instead, with nothing of the article: the app then reads
 * `GET /member-articles/[slug]` when a member is signed in, and offers
 * sign-in otherwise. That such an article exists is no secret (its web page
 * is public); its title and text are what only a member is sent. Any other
 * slug is 404 `notFound`.
 */
export type MobileArticle = MobileArticleSummary & {
  /**
   * The language of the version sent. Differs from the one asked for when
   * the article has no version in it; the app then says so above the body.
   */
  locale: string;
  body: MobileArticleBody;
};

/**
 * One member article as a row of its author's list draws it. The title and
 * excerpt are plain text the text check judged together with the body.
 */
export type MobileMemberArticleSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  /** ISO 8601. */
  publishedAt: string;
  /** The viewer wrote it. */
  self: boolean;
  /**
   * The text check has passed the article's current title, excerpt and
   * body. Always true for another member's article; false on the viewer's
   * own until the check passes it, which is when others see it.
   */
  checked: boolean;
};

/**
 * `GET /members/[username]/articles?page=`: one page of the member articles
 * a member published, newest first; 404 `notFound` for a member the viewer
 * may not be shown, as on their profile. Drafts are never sent, the
 * viewer's own included: those are on `GET /my-articles`.
 */
export type MobileMemberArticlesPage = {
  articles: MobileMemberArticleSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/**
 * `GET /member-articles/[slug]`: one published member article, for a
 * registered member who is not suspended (401, 403 `banned`, 403
 * `profileRequired` otherwise, as on the leaderboards).
 *
 * Another member's article is sent only when its current text passed the
 * text check, its author can be named (a live public profile, not suspended,
 * no block between the two) and the viewer has no open report on it; every
 * other case is 404 `notFound`, one answer for every reason. The viewer's
 * own published article is sent checked or not.
 */
export type MobileMemberArticle = MobileMemberArticleSummary & {
  /** The `articles` id: what a report (`targetType: "article"`) names. */
  id: string;
  /** `null` exactly when `self` is true. */
  author: MobileLeaderboardPlayer | null;
  /** Always `blocks`, holding no image, embed or link. */
  body: Extract<MobileArticleBody, { format: "blocks" }>;
};

/**
 * The most a member article's title may hold, in characters once trimmed.
 * The server refuses a longer one; the forms stop at it.
 */
export const MEMBER_ARTICLE_TITLE_MAX_LENGTH = 120;

/**
 * Where a member's own article stands: `removed` is one a moderator took
 * down, which its author can still open and delete but no longer save or
 * publish.
 */
export const MOBILE_OWN_ARTICLE_STATUSES = [
  "draft",
  "published",
  "removed",
] as const;
export type MobileOwnArticleStatus =
  (typeof MOBILE_OWN_ARTICLE_STATUSES)[number];

/** One of the member's own articles as a row of their list draws it. */
export type MobileOwnArticleSummary = {
  id: string;
  slug: string;
  title: string;
  status: MobileOwnArticleStatus;
  /** ISO 8601 of the first publication, kept while it is a draft again; `null` when never published. */
  publishedAt: string | null;
  /** ISO 8601. */
  updatedAt: string;
  /**
   * Whether the text check has passed the current text. It judges published
   * articles only; the app shows "In review" for a published one that is
   * not checked, and nothing for a draft.
   */
  checked: boolean;
};

/**
 * `GET /my-articles`: every member article the caller wrote, in any status,
 * most recently changed first. For a registered member who is not suspended
 * (401, 403 `banned`, 403 `profileRequired` otherwise).
 *
 * `canWrite` says whether the member may create, save and publish (the web's
 * allow-list for writing member articles); one who may not still gets their
 * list, and can unpublish and delete.
 */
export type MobileOwnArticles = {
  canWrite: boolean;
  articles: MobileOwnArticleSummary[];
};

/**
 * `GET /my-articles/[id]`: one of the caller's own articles for the app's
 * editor; 404 `notFound` for any other id.
 *
 * `blocks` is the whole body, link targets included, since it is the
 * author's own. It is `null` when the body holds something the app's editor
 * cannot write back (an image, an embed, a code block's language): the app
 * then offers no editor for the body, so that saving cannot lose it.
 */
export type MobileOwnArticle = MobileOwnArticleSummary & {
  blocks: MobileArticleBlock[] | null;
};

/**
 * The body of `POST /my-articles` (201 `{ id }`, a new draft; `locale` is
 * the language the article is written in, fixed from then on) and of
 * `PATCH /my-articles/[id]` (`{ success: true }`; `locale` is ignored).
 *
 * `blocks` may hold headings of level 2 and 3, paragraphs, lists, quotes,
 * rules and code, and in their text bold, italic, strike, code and links.
 * Refusals: 400 `invalidInput` (not this shape), 422 `invalidTitle` (empty
 * or over 120 characters), 422 `invalidContent` (a block the editor cannot
 * write, an unsafe link, too long or too deep), 403 `notAvailable` (the
 * member may not write articles), 403 `termsAcceptanceRequired`, 404
 * `notFound`, 409 `removedByModeration`, 429 `rateLimited`.
 *
 * `POST /my-articles/[id]/publication` publishes the saved version (`{
 * slug }`; 422 `invalidContent` for an empty body) and `DELETE` on it takes
 * the article back to a draft; `DELETE /my-articles/[id]` deletes it for
 * good. Each answers with the refusals above that apply.
 */
export type MobileOwnArticleRequest = {
  title: string;
  blocks: MobileArticleBlock[];
  locale?: string;
};

/**
 * One field an edit of a puzzle or a position-memory problem changed, with
 * its value before (`from`) and after (`to`). `solution` is a puzzle's
 * answer lines, one array per line, each move with its author's note.
 *
 * The position and the moves are always sent: they were validated as chess
 * when they were written and are no text of the member's. An earlier title
 * or description, and the notes on the moves, are the author's text, and the
 * app shows another member's text only once the text check has passed it.
 * They are sent to the author, and to another registered member once the
 * check has passed this edit's text, under the rules of another member's
 * problem (a nameable author, no block either way, no open report). Anyone
 * else is told only that the field changed: `withheld` in place of the two
 * values, or `notesWithheld` with every note sent as `null`.
 *
 * The set of fields is closed: the server drops a stored change of any other
 * field, which an app built before that field existed could not draw.
 */
export type MobileProblemRevisionChange =
  | { field: "title" | "description"; from: string | null; to: string | null }
  | { field: "title" | "description"; withheld: true }
  | { field: "fen"; from: string; to: string }
  | {
      field: "solution";
      from: PuzzleSolutionMove[][];
      to: PuzzleSolutionMove[][];
      notesWithheld: boolean;
    };

/**
 * One edit of a problem. `changes` is empty when the edit changed only
 * fields this version of the API does not send; the edit is still listed,
 * so that it does not go unseen.
 *
 * No editor is sent. Only a problem's author can edit its content, and the
 * problem's page already names the author under the rules for showing a
 * member, so the history has no member to show.
 */
export type MobileProblemRevision = {
  id: string;
  /** ISO 8601. */
  createdAt: string;
  changes: MobileProblemRevisionChange[];
};

/**
 * `GET /puzzles/[id]/history` and `GET /position-memory/[id]/history`: the
 * edits made to a problem, newest first, for anyone the app offers the
 * problem itself (a featured one without a token; with one, also the
 * caller's own and another member's that the app shows them). 404
 * `notFound` for any other problem.
 *
 * Open to every reader of the problem, as the web's history page is: a
 * player who solved it earlier must be able to see that it changed, and how.
 */
export type MobileProblemHistory = {
  revisions: MobileProblemRevision[];
};
