import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { formatChangeLogMoveLabel } from "@blindfold-chess/features/game-play";

import { useAuth } from "../../auth/use-auth";
import { Button, ListRow, ListSection } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { SkeletonBlock, SkeletonText } from "../../components/Skeleton";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { showAuthPrompt } from "../account/auth-prompt";
import type { HiddenComments } from "../announcements/comment-thread";
import type { ReviewView } from "../game-history/GameReview";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";
import { CommentComposer, type ComposerIntent } from "./CommentComposer";
import {
  boardPlyOfCommentPly,
  commentCount,
  commentedPlies,
  commentPlyOfBoardPly,
  threadsByPly,
  visibleGameComments,
  withComment,
  withoutSubtrees,
  type CommentPly,
  type CommentThread,
} from "./game-comment-thread";
import {
  deleteGameComment,
  fetchGameComments,
  likeGameComment,
  type GameComment,
} from "./game-comments-api";

/** What of the published game the comments are drawn against. */
export type GameCommentsGame = {
  readonly id: string;
  readonly moves: readonly string[];
  readonly startingFen?: string;
  /** Leading moves set up rather than played: the game did not start from the standard position. */
  readonly setupPlies?: number;
};

/** What the screen hands `GameReview` and draws itself, from {@link useGameComments}. */
export type GameCommentsParts = {
  /** `GameReview`'s `belowBoard`: the comments on the position shown. */
  readonly belowBoard: (view: ReviewView) => ReactNode;
  /** `GameReview`'s `belowMoves`: every comment, grouped by move. */
  readonly belowMoves: (view: ReviewView) => ReactNode;
  /** `GameReview`'s `commentedMoveIndexes`: the moves the list marks. */
  readonly commentedMoveIndexes: ReadonlySet<number>;
  /** The writing sheet, drawn anywhere on the screen. */
  readonly sheet: ReactNode;
  /** `PlayerActionsSheet` blocked a member: their comments go at once. */
  readonly onBlocked: (userId: string) => void;
  /** The block was undone: their comments come back. */
  readonly onUnblocked: (userId: string) => void;
  /** `PlayerActionsSheet` reported a comment: it goes at once. */
  readonly onReported: (commentId: string) => void;
};

/**
 * How long the comment a link opened on stays highlighted: long enough to
 * find it once the scroll has settled, short enough not to read as a state
 * the comment is in.
 */
const FOCUS_HIGHLIGHT_MS = 2500;

const NOTHING_HIDDEN: HiddenComments = {
  blockedUserIds: new Set(),
  reportedIds: new Set(),
};

/**
 * Game Comments (対局へのコメント): the comments on a published game, read
 * and written on its page — the comments on the position shown right under
 * the board, and every comment grouped by move under the move list.
 *
 * @description
 * **Where they are drawn.** The board's own comments sit right under it
 * (`belowBoard`): the comments on the move that led to the position shown,
 * and at the start position the comments on the game as a whole
 * (`ply: null`), headed "About the starting position" instead when the game
 * did not start from the standard position, as on the web. Below the move
 * list (`belowMoves`), "All comments" groups every comment under its move,
 * whose heading shows that move on the board and scrolls back up to it. The
 * move list marks each move that has comments. These are the web's two
 * views, the thread of each move and the feed of the whole game, carried
 * over as they are: what matters is that the board and what is said about
 * it stay together.
 *
 * **The viewer's own comment comes before it is checked.** The server sends
 * the viewer's own comment from the moment it is written (`self: true`,
 * `checked: false`), and its line says "You" and "In review"; other members
 * see it only once the text check has passed it. The check runs right after
 * the write, so this usually lasts seconds, and up to ten minutes only when
 * it failed and the periodic job retries it. A comment that vanished right
 * after it was posted would read as a failed post, so it is the viewer's
 * own game's treatment applied to a comment.
 *
 * **Plain text.** The body is drawn exactly as written, in a `Text` that
 * follows the system text size: no Markdown and no link detection, so an
 * address a member wrote cannot be tapped (which would turn comments into a
 * way to send players to spam, phishing or payment outside the app). The
 * web's move references (`8. Bd3` in a comment, tapped to play the line on
 * the board) are deliberately left out for now: they need the web's
 * tokenizer (`apps/web/src/lib/move-references/`) moved into a package
 * first (Tracking: GitHub issue #212).
 *
 * **Other members.** Like every screen that shows another member, the page
 * is closed to signed-out players (the screen itself is), the list is read
 * through an endpoint that drops either side's blocks and the viewer's
 * reports, and each other member's line has its own "⋯" for Report (naming
 * the comment) and Block (its author), through the screen's
 * `PlayerActionsSheet`. A block or a report takes the comments off at once,
 * with every reply under them. The list is read again whenever the screen
 * regains the focus and is never kept on the device; while the first
 * reading is under way, rows of a comment's shape hold its room.
 *
 * **Writing.** "Write a comment" under the board opens `CommentComposer`
 * for the position shown; Reply on a line answers that comment; the
 * viewer's own "⋯" offers Edit and Delete in the same sheet. Deleting asks
 * first, as nothing takes it back and the replies under it are no longer
 * shown either. A like is set or taken back at once and put back if the
 * server refuses.
 *
 * **Opened on one comment.** A notification about a comment opens the page
 * with `focusCommentId`, the board already on the comment's move. Once the
 * list has arrived with that comment in it, the comment's line under the
 * board scrolls into sight (once, not again on a later reading) and is
 * tinted for a moment. When it is not in the list (deleted, not through
 * the text check yet, its author blocked) nothing scrolls and the page is
 * simply the game, as a link to a comment that is gone has nothing better
 * to show.
 */
export function useGameComments({
  game,
  onActions,
  focusCommentId,
}: {
  readonly game: GameCommentsGame;
  /** Another member's "⋯" was tapped: open `PlayerActionsSheet` for them. */
  readonly onActions: (player: ModeratedPlayer) => void;
  /** The comment the page was opened on, to scroll to and highlight. */
  readonly focusCommentId?: string;
}): GameCommentsParts {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  const viewerId = auth.status === "signedIn" ? auth.account?.userId : null;
  const gameId = game.id;

  // What was asked for and its answer; an answer for another game or
  // account is not this list's.
  const request = `${gameId}|${viewerId ?? ""}`;
  const [answer, setAnswer] = useState<{
    request: string;
    comments: GameComment[] | "failed";
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [hidden, setHidden] = useState<HiddenComments>(NOTHING_HIDDEN);
  const [intent, setIntent] = useState<ComposerIntent | null>(null);
  const [liking, setLiking] = useState<ReadonlySet<string>>(new Set());

  // Read on every focus: a block or a deletion made elsewhere shows at the
  // next look. A failed reading keeps the list already shown.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void fetchGameComments(gameId).then((result) => {
        if (!active) return;
        const comments = Array.isArray(result) ? result : "failed";
        setAnswer((prev) =>
          comments === "failed" &&
          prev?.request === request &&
          Array.isArray(prev.comments)
            ? prev
            : { request, comments },
        );
      });
      return () => {
        active = false;
      };
      // `attempt` reads it again after a failure's retry.
    }, [gameId, request, attempt]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const all = answer?.request === request ? answer.comments : null;
  const visible = useMemo(
    () =>
      all === null || all === "failed" ? all : visibleGameComments(all, hidden),
    [all, hidden],
  );
  const threads = useMemo<ReadonlyMap<CommentPly, readonly CommentThread[]>>(
    () => (Array.isArray(visible) ? threadsByPly(visible) : new Map()),
    [visible],
  );
  // The comment the page was opened on, while it is highlighted: from the
  // reading that has it until the highlight's time is up.
  const [focusEnded, setFocusEnded] = useState(false);
  const focusedId =
    !focusEnded &&
    focusCommentId !== undefined &&
    Array.isArray(visible) &&
    visible.some((c) => c.id === focusCommentId)
      ? focusCommentId
      : null;
  useEffect(() => {
    if (focusedId === null) return;
    const timer = setTimeout(() => setFocusEnded(true), FOCUS_HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [focusedId]);
  const revealed = useRef(false);
  const commentedMoveIndexes = useMemo(
    () =>
      new Set([...threads.keys()].filter((ply): ply is number => ply !== null)),
    [threads],
  );

  const update = (change: (comments: GameComment[]) => GameComment[]) =>
    setAnswer((prev) =>
      prev && Array.isArray(prev.comments)
        ? { ...prev, comments: change(prev.comments) }
        : prev,
    );

  const like = (comment: GameComment) => {
    if (liking.has(comment.id)) return;
    if (auth.status !== "signedIn") {
      showAuthPrompt("signedOut", t, router);
      return;
    }
    if (auth.account?.username === null) {
      showAuthPrompt("username", t, router);
      return;
    }
    const want = !comment.liked;
    const setLike = (liked: boolean, likeCount: number) =>
      update((comments) =>
        comments.map((c) =>
          c.id === comment.id ? { ...c, liked, likeCount } : c,
        ),
      );
    setLike(want, Math.max(0, comment.likeCount + (want ? 1 : -1)));
    setLiking((s) => new Set(s).add(comment.id));
    void likeGameComment(gameId, comment.id, want).then((result) => {
      setLiking((s) => {
        const next = new Set(s);
        next.delete(comment.id);
        return next;
      });
      if (typeof result !== "string") {
        setLike(result.liked, result.likeCount);
        return;
      }
      setLike(comment.liked, comment.likeCount);
      if (result === "signedOut") showAuthPrompt("signedOut", t, router);
      else if (result === "profileRequired") {
        showAuthPrompt("username", t, router);
      } else Alert.alert(t("likes.failed"));
    });
  };

  const remove = async (comment: GameComment): Promise<string | null> => {
    const result = await deleteGameComment(gameId, comment.id);
    // Gone already counts as deleted: the list only has to lose it.
    if ("error" in result && result.error !== "notFound") return result.error;
    update((comments) => withoutSubtrees(comments, [comment.id]));
    return null;
  };

  const startsAside =
    game.startingFen !== undefined || (game.setupPlies ?? 0) > 0;
  const lines: CommentLines = {
    threads,
    state:
      visible === null ? "loading" : visible === "failed" ? "failed" : "ready",
    retry: () => setAttempt((n) => n + 1),
    startsAside,
    moveLabel: (ply) =>
      moveLabel(t, ply, game.moves, game.startingFen, startsAside),
    onLike: like,
    onReply: (comment, name) =>
      setIntent({ kind: "reply", parent: comment, parentName: name }),
    onActions,
    onOwnActions: (comment) => setIntent({ kind: "own", comment }),
    focusedId,
  };

  return {
    belowBoard: (view) => (
      <MoveComments
        lines={lines}
        ply={commentPlyOfBoardPly(view.ply)}
        onWrite={(ply, title) => setIntent({ kind: "new", ply, title })}
        onFocusedLayout={(line) => {
          if (revealed.current) return;
          revealed.current = true;
          view.scrollIntoView(line);
        }}
      />
    ),
    belowMoves: (view) => (
      <AllComments lines={lines} onShowPly={view.showPly} />
    ),
    commentedMoveIndexes,
    sheet: (
      <CommentComposer
        gameId={gameId}
        intent={intent}
        onClose={() => setIntent(null)}
        onSaved={(comment) =>
          update((comments) => withComment(comments, comment))
        }
        onDelete={remove}
      />
    ),
    onBlocked: (userId) =>
      setHidden((h) => ({
        ...h,
        blockedUserIds: new Set(h.blockedUserIds).add(userId),
      })),
    onUnblocked: (userId) =>
      setHidden((h) => {
        const blockedUserIds = new Set(h.blockedUserIds);
        blockedUserIds.delete(userId);
        return { ...h, blockedUserIds };
      }),
    onReported: (commentId) =>
      setHidden((h) => ({
        ...h,
        reportedIds: new Set(h.reportedIds).add(commentId),
      })),
  };
}

/**
 * A ply's name in the headings: the move with its number ("12... Nf6"), or
 * for the game's own comments "Whole game" ("Starting position" when the
 * game did not start from the standard position).
 */
function moveLabel(
  t: TFunction,
  ply: CommentPly,
  moves: readonly string[],
  startingFen: string | undefined,
  startsAside: boolean,
): string {
  if (ply === null) {
    return startsAside
      ? t("sharedGames.comments.startPosition")
      : t("sharedGames.comments.wholeGame");
  }
  const number = formatChangeLogMoveLabel(ply + 1, startingFen) ?? "";
  return `${number} ${moves[ply] ?? ""}`.trim();
}

/** What both lists draw their lines from. */
type CommentLines = {
  readonly threads: ReadonlyMap<CommentPly, readonly CommentThread[]>;
  readonly state: "loading" | "failed" | "ready";
  readonly retry: () => void;
  /** The game did not start from the standard position. */
  readonly startsAside: boolean;
  readonly moveLabel: (ply: CommentPly) => string;
  readonly onLike: (comment: GameComment) => void;
  readonly onReply: (comment: GameComment, name: string) => void;
  readonly onActions: (player: ModeratedPlayer) => void;
  readonly onOwnActions: (comment: GameComment) => void;
  /** The comment the page was opened on while it is highlighted, else null. */
  readonly focusedId: string | null;
};

/** The comments on the position shown, and the entry to write one. */
function MoveComments({
  lines,
  ply,
  onWrite,
  onFocusedLayout,
}: {
  lines: CommentLines;
  ply: CommentPly;
  onWrite: (ply: CommentPly, title: string) => void;
  /** The highlighted comment's line was laid out here: scroll it into sight. */
  onFocusedLayout: (line: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const threads = lines.threads.get(ply) ?? [];
  const label = lines.moveLabel(ply);
  const title =
    ply !== null
      ? t("sharedGames.comments.moveTitle", { move: label })
      : lines.startsAside
        ? t("sharedGames.comments.startTitle")
        : t("sharedGames.comments.gameTitle");
  const composeTitle =
    ply !== null
      ? t("sharedGames.comments.composer.newMoveTitle", { move: label })
      : lines.startsAside
        ? t("sharedGames.comments.composer.newStartTitle")
        : t("sharedGames.comments.composer.newGameTitle");

  return (
    <View style={styles.section} testID="game-comments-move">
      <ListSection title={title}>
        {lines.state === "loading" ? (
          [0, 1].map((i) => <CommentSkeleton key={i} index={i} />)
        ) : lines.state === "failed" ? (
          <ListRow
            title={t("sharedGames.comments.loadFailed")}
            onPress={lines.retry}
            accessory="none"
            testID="game-comments-failed"
          />
        ) : threads.length === 0 ? (
          <ListRow
            title={
              ply === null
                ? t("sharedGames.comments.emptyGame")
                : t("sharedGames.comments.empty")
            }
            testID="game-comments-empty"
          />
        ) : (
          threads.map((thread) => (
            <ThreadLines
              key={thread.comment.id}
              thread={thread}
              lines={lines}
              testIDPrefix="game-comment"
              onFocusedLayout={onFocusedLayout}
            />
          ))
        )}
      </ListSection>
      <Button
        title={t("sharedGames.comments.write")}
        icon="chatbubble-outline"
        variant="outline"
        fullWidth
        onPress={() => onWrite(ply, composeTitle)}
        testID="game-comments-write"
      />
    </View>
  );
}

/** Every comment, under a heading per move that shows the move on the board. */
function AllComments({
  lines,
  onShowPly,
}: {
  lines: CommentLines;
  onShowPly: (boardPly: number) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const plies = commentedPlies(lines.threads);

  return (
    <ListSection title={t("sharedGames.comments.allTitle")}>
      {lines.state === "loading" ? (
        <CommentSkeleton index={0} />
      ) : lines.state === "failed" ? (
        <ListRow
          title={t("sharedGames.comments.loadFailed")}
          onPress={lines.retry}
          accessory="none"
        />
      ) : plies.length === 0 ? (
        <ListRow
          title={t("sharedGames.comments.allEmpty")}
          testID="game-comments-all-empty"
        />
      ) : (
        plies.map((ply) => {
          const threads = lines.threads.get(ply) ?? [];
          const label = lines.moveLabel(ply);
          const count = commentCount(threads);
          return (
            <View key={ply ?? "game"}>
              <Pressable
                onPress={() => onShowPly(boardPlyOfCommentPly(ply))}
                accessibilityRole="button"
                accessibilityLabel={t("sharedGames.comments.showMove", {
                  label,
                  count,
                })}
                testID={`game-comments-group-${ply ?? "game"}`}
                style={({ pressed }) => [
                  styles.groupHeading,
                  { backgroundColor: pressed ? colors.muted : "transparent" },
                ]}
              >
                <Text
                  style={[styles.groupLabel, { color: colors.linkPrimary }]}
                >
                  {t("sharedGames.comments.groupCount", { label, count })}
                </Text>
                <Ionicons
                  name="arrow-up"
                  size={16}
                  color={colors.linkPrimary}
                />
              </Pressable>
              {threads.map((thread) => (
                <ThreadLines
                  key={thread.comment.id}
                  thread={thread}
                  lines={lines}
                  testIDPrefix="all-game-comment"
                />
              ))}
            </View>
          );
        })
      )}
    </ListSection>
  );
}

/** A top-level comment and its replies, one flat list under it. */
function ThreadLines({
  thread,
  lines,
  testIDPrefix,
  onFocusedLayout,
}: {
  thread: CommentThread;
  lines: CommentLines;
  testIDPrefix: string;
  /** Given only under the board, where a link scrolls to its comment. */
  onFocusedLayout?: (line: ViewInstance | null) => void;
}) {
  return (
    <View>
      <CommentLine
        comment={thread.comment}
        replyTo={null}
        lines={lines}
        testID={`${testIDPrefix}-${thread.comment.id}`}
        onFocusedLayout={onFocusedLayout}
      />
      {thread.replies.map((reply) => (
        <CommentLine
          key={reply.comment.id}
          comment={reply.comment}
          replyTo={reply.replyTo}
          lines={lines}
          testID={`${testIDPrefix}-${reply.comment.id}`}
          onFocusedLayout={onFocusedLayout}
        />
      ))}
    </View>
  );
}

/** The name a comment's line shows: the author's, or "You" for the viewer's own. */
function authorName(t: TFunction, comment: GameComment): string {
  return comment.author
    ? comment.author.displayName || comment.author.username
    : t("leaderboard.you");
}

function CommentLine({
  comment,
  replyTo,
  lines,
  testID,
  onFocusedLayout,
}: {
  comment: GameComment;
  /** The reply it answers, named above its text; null for none. */
  replyTo: GameComment | null;
  lines: CommentLines;
  testID: string;
  onFocusedLayout?: (line: ViewInstance | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const lineRef = useRef<ViewInstance>(null);
  const focused = lines.focusedId === comment.id;
  const author = comment.author;
  const name = authorName(t, comment);
  const avatarUrl = author
    ? author.avatarUrl
    : auth.status === "signedIn"
      ? auth.account?.avatarUrl
      : null;
  const date = new Date(comment.createdAt).toLocaleDateString(i18n.language);
  const meta = [
    date,
    comment.edited ? t("sharedGames.comments.edited") : null,
    comment.self && !comment.checked
      ? t("sharedGames.comments.inReview")
      : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
  const likeLabel = t(
    comment.liked ? "likes.unlikeWithCount" : "likes.likeWithCount",
    {
      count: comment.likeCount,
    },
  );

  return (
    <View
      ref={lineRef}
      style={[
        styles.comment,
        comment.threadId !== null && styles.reply,
        focused && { backgroundColor: colors.infoSoft },
      ]}
      onLayout={
        focused && onFocusedLayout
          ? () => onFocusedLayout(lineRef.current)
          : undefined
      }
      testID={testID}
    >
      <View style={styles.header}>
        <MemberLink
          username={author ? author.username : null}
          name={name}
          accessibilityLabel={`${name}, ${meta}`}
          style={styles.author}
          testID={`${testID}-author`}
        >
          {/* Keyed by the URL so that a new picture gets another try after
              an earlier one failed to load. */}
          <MemberAvatar
            key={avatarUrl ?? ""}
            url={avatarUrl}
            size={AVATAR_SIZE}
          />
          <View style={styles.meta}>
            <Text
              style={[styles.name, { color: colors.foreground }]}
              numberOfLines={2}
            >
              {name}
            </Text>
            <Text
              style={[styles.date, { color: colors.mutedForeground }]}
              testID={
                comment.self && !comment.checked
                  ? `${testID}-in-review`
                  : undefined
              }
            >
              {meta}
            </Text>
          </View>
        </MemberLink>
        <Pressable
          onPress={() =>
            author
              ? lines.onActions({
                  userId: author.userId,
                  name,
                  // The report names the comment, so its body reaches the
                  // moderators as the evidence; Block is on its author.
                  reportTarget: {
                    targetType: "game_comment",
                    targetId: comment.id,
                  },
                })
              : lines.onOwnActions(comment)
          }
          accessibilityRole="button"
          accessibilityLabel={
            author
              ? t("leaderboard.actionsFor", { name })
              : t("sharedGames.comments.ownActions")
          }
          testID={`${testID}-actions`}
          style={({ pressed }) => [
            styles.iconButton,
            { backgroundColor: pressed ? colors.muted : "transparent" },
          ]}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={20}
            color={colors.mutedForeground}
          />
        </Pressable>
      </View>
      {replyTo ? (
        <Text style={[styles.replyTo, { color: colors.mutedForeground }]}>
          {t("sharedGames.comments.replyingTo", {
            name: authorName(t, replyTo),
          })}
        </Text>
      ) : null}
      {/* Plain text on purpose: no Markdown, no link detection. */}
      <Text style={[styles.body, { color: colors.foreground }]}>
        {comment.body}
      </Text>
      {/* Side by side, each 44pt tall by its own size and apart by the gap:
          no hitSlop reaches into a neighbour. */}
      <View style={styles.actions}>
        <Pressable
          onPress={() => lines.onLike(comment)}
          accessibilityRole="button"
          accessibilityLabel={likeLabel}
          accessibilityState={{ selected: comment.liked }}
          testID={`${testID}-like`}
          style={({ pressed }) => [
            styles.action,
            {
              backgroundColor:
                comment.liked || pressed ? colors.likeTint : "transparent",
            },
          ]}
        >
          <Ionicons
            name={comment.liked ? "heart" : "heart-outline"}
            size={18}
            color={comment.liked ? colors.like : colors.mutedForeground}
          />
          <Text
            style={[
              styles.actionLabel,
              styles.count,
              { color: comment.liked ? colors.like : colors.mutedForeground },
            ]}
          >
            {comment.likeCount}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => lines.onReply(comment, name)}
          accessibilityRole="button"
          testID={`${testID}-reply`}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: pressed ? colors.muted : "transparent" },
          ]}
        >
          <Ionicons
            name="arrow-undo-outline"
            size={18}
            color={colors.linkPrimary}
          />
          <Text style={[styles.actionLabel, { color: colors.linkPrimary }]}>
            {t("sharedGames.comments.reply")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** The name and body bars' widths of the two placeholder rows. */
const SKELETON_WIDTHS = [
  ["40%", "88%"],
  ["30%", "64%"],
] as const;

/** A comment's shape while the list loads: avatar, name, date, two lines. */
function CommentSkeleton({ index }: { index: number }) {
  const [nameWidth, bodyWidth] =
    SKELETON_WIDTHS[index % 2] ?? SKELETON_WIDTHS[0];
  return (
    <View style={styles.comment}>
      <View style={styles.header}>
        <SkeletonBlock
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
          radius={AVATAR_SIZE / 2}
        />
        <View style={styles.meta}>
          <SkeletonText width={nameWidth} lineHeight={NAME_LINE} />
          <SkeletonText width={80} lineHeight={DATE_LINE} />
        </View>
      </View>
      <SkeletonText width="100%" lineHeight={BODY_LINE} />
      <SkeletonText width={bodyWidth} lineHeight={BODY_LINE} />
      <SkeletonBlock width={96} height={touchTarget.actionSize} />
    </View>
  );
}

/** An announcement comment's sizes: the same member, drawn alike. */
const AVATAR_SIZE = 32;
const NAME_LINE = 20;
const DATE_LINE = 18;
const BODY_LINE = 22;

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
  },
  comment: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  // A reply sits under its thread's comment, set in by about an avatar's
  // width; a reply to a reply is not set in further.
  reply: {
    paddingLeft: spacing.md + spacing.xl,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar, name and date: one button that opens the author's profile.
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  // Shrinks before the "⋯" does: a long name wraps onto a second line.
  meta: {
    flexGrow: 1,
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: NAME_LINE,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: DATE_LINE,
  },
  replyTo: {
    fontSize: fontSize.sm,
    lineHeight: DATE_LINE,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: BODY_LINE,
  },
  iconButton: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm,
    // The buttons' own side padding lines their glyphs up with the text.
    marginLeft: -spacing.sm,
    paddingBottom: spacing.xs,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    minWidth: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.full,
  },
  actionLabel: {
    fontSize: fontSize.sm,
  },
  count: {
    fontVariant: ["tabular-nums"],
  },
  groupHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.md,
  },
  groupLabel: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});
