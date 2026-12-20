import { describe, expect, it } from "vitest";

import type { GameComment } from "./game-comments-api";
import {
  boardPlyOfCommentPly,
  commentCount,
  commentedPlies,
  commentPlyOfBoardPly,
  threadsByPly,
  visibleGameComments,
  withComment,
  withoutSubtrees,
} from "./game-comment-thread";

let clock = 0;

function comment(
  id: string,
  options: {
    ply?: number | null;
    parentId?: string;
    threadId?: string;
    authorId?: string | null;
  } = {},
): GameComment {
  clock += 1;
  const authorId =
    options.authorId === undefined ? "u-other" : options.authorId;
  return {
    id,
    ply: options.ply === undefined ? 0 : options.ply,
    parentId: options.parentId ?? null,
    threadId: options.threadId ?? null,
    body: id,
    createdAt: new Date(Date.UTC(2026, 11, 20, 0, 0, clock)).toISOString(),
    edited: false,
    likeCount: 0,
    liked: false,
    author:
      authorId === null
        ? null
        : {
            userId: authorId,
            username: authorId,
            displayName: null,
            avatarUrl: null,
          },
    self: authorId === null,
    checked: true,
  };
}

const NOTHING_HIDDEN = {
  blockedUserIds: new Set<string>(),
  reportedIds: new Set<string>(),
};

const ids = (comments: readonly GameComment[]) => comments.map((c) => c.id);

describe("board ply and comment ply", () => {
  it("puts the game's comments at the start position and a move's after it", () => {
    expect(commentPlyOfBoardPly(0)).toBeNull();
    expect(commentPlyOfBoardPly(1)).toBe(0);
    expect(commentPlyOfBoardPly(12)).toBe(11);
    expect(boardPlyOfCommentPly(null)).toBe(0);
    expect(boardPlyOfCommentPly(11)).toBe(12);
  });
});

describe("threadsByPly", () => {
  it("draws a reply to a reply in the same flat list as its thread, naming the reply it answers", () => {
    const top = comment("top", { ply: 4 });
    const reply = comment("reply", {
      ply: 4,
      parentId: "top",
      threadId: "top",
    });
    const deeper = comment("deeper", {
      ply: 4,
      parentId: "reply",
      threadId: "top",
    });

    const threads = threadsByPly([top, reply, deeper]).get(4);

    expect(threads).toHaveLength(1);
    expect(threads?.[0]?.comment.id).toBe("top");
    expect(
      threads?.[0]?.replies.map((r) => [r.comment.id, r.replyTo?.id ?? null]),
    ).toEqual([
      ["reply", null],
      ["deeper", "reply"],
    ]);
  });

  it("groups threads by their ply, the game's own under null", () => {
    const game = comment("game", { ply: null });
    const move = comment("move", { ply: 2 });
    const threads = threadsByPly([game, move]);
    expect(threads.get(null)?.map((t) => t.comment.id)).toEqual(["game"]);
    expect(threads.get(2)?.map((t) => t.comment.id)).toEqual(["move"]);
    expect(threads.get(3)).toBeUndefined();
  });

  it("puts a reply added on this screen under its thread, oldest first", () => {
    const top = comment("top");
    const other = comment("other");
    const first = comment("first", { parentId: "top", threadId: "top" });
    const added = comment("added", { parentId: "top", threadId: "top" });
    const threads = threadsByPly([top, first, other, added]).get(0);
    expect(threads?.[0]?.replies.map((r) => r.comment.id)).toEqual([
      "first",
      "added",
    ]);
  });

  it("leaves out a reply whose thread is not in the list", () => {
    const orphan = comment("orphan", { parentId: "gone", threadId: "gone" });
    expect(threadsByPly([orphan]).size).toBe(0);
  });
});

describe("visibleGameComments", () => {
  it("takes a reported top-level comment off with its replies", () => {
    const comments = [
      comment("top"),
      comment("reply", { parentId: "top", threadId: "top" }),
      comment("other"),
    ];
    const visible = visibleGameComments(comments, {
      ...NOTHING_HIDDEN,
      reportedIds: new Set(["top"]),
    });
    expect(ids(visible)).toEqual(["other"]);
  });

  it("takes a blocked member's comments off, and the replies under them however deep", () => {
    const comments = [
      comment("top", { authorId: "u-a" }),
      comment("blocked", {
        parentId: "top",
        threadId: "top",
        authorId: "u-blocked",
      }),
      comment("answer", {
        parentId: "blocked",
        threadId: "top",
        authorId: "u-a",
      }),
      comment("sibling", { parentId: "top", threadId: "top", authorId: "u-a" }),
    ];
    const visible = visibleGameComments(comments, {
      ...NOTHING_HIDDEN,
      blockedUserIds: new Set(["u-blocked"]),
    });
    expect(ids(visible)).toEqual(["top", "sibling"]);
  });

  it("never takes the viewer's own comments off", () => {
    const own = comment("own", { authorId: null });
    expect(ids(visibleGameComments([own], NOTHING_HIDDEN))).toEqual(["own"]);
  });
});

describe("withoutSubtrees", () => {
  it("takes a deleted comment off with the replies under it", () => {
    const comments = [
      comment("top"),
      comment("reply", { parentId: "top", threadId: "top" }),
      comment("deeper", { parentId: "reply", threadId: "top" }),
      comment("other"),
    ];
    expect(ids(withoutSubtrees(comments, ["reply"]))).toEqual(["top", "other"]);
    expect(ids(withoutSubtrees(comments, ["top"]))).toEqual(["other"]);
  });
});

describe("withComment", () => {
  it("replaces a comment in place, or adds a new one last", () => {
    const a = comment("a");
    const b = comment("b");
    const edited = { ...a, body: "edited" };
    expect(withComment([a, b], edited)).toEqual([edited, b]);
    const c = comment("c");
    expect(ids(withComment([a, b], c))).toEqual(["a", "b", "c"]);
  });
});

describe("commentedPlies and commentCount", () => {
  it("lists the game's comments first, then the moves in order, and counts replies", () => {
    const threads = threadsByPly([
      comment("late", { ply: 9 }),
      comment("game", { ply: null }),
      comment("early", { ply: 1 }),
      comment("reply", { ply: 1, parentId: "early", threadId: "early" }),
    ]);
    expect(commentedPlies(threads)).toEqual([null, 1, 9]);
    expect(commentCount(threads.get(1) ?? [])).toBe(2);
    expect(commentCount([])).toBe(0);
  });
});
