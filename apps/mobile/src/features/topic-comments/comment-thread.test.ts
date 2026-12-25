import { describe, expect, it } from "vitest";

import type { MobileTopicComment } from "@blindfold-chess/features/mobile-api";

import { visibleComments } from "./comment-thread";

function comment(
  id: string,
  threadId: string | null,
  authorId: string | null,
): MobileTopicComment {
  return {
    id,
    threadId,
    body: id,
    createdAt: "2026-12-18T09:00:00.000Z",
    edited: false,
    author:
      authorId === null
        ? null
        : { userId: authorId, username: authorId, displayName: null },
    self: authorId === null,
  };
}

const COMMENTS = [
  comment("t1", null, "alice"),
  comment("r1", "t1", "bob"),
  comment("r2", "t1", null),
  comment("t2", null, "bob"),
  comment("r3", "t2", "alice"),
  comment("t3", null, null),
];

const ids = (list: MobileTopicComment[]) => list.map((c) => c.id);
const none = new Set<string>();

describe("visibleComments", () => {
  it("keeps every comment, in order, when nothing was hidden", () => {
    expect(
      ids(
        visibleComments(COMMENTS, { blockedUserIds: none, reportedIds: none }),
      ),
    ).toEqual(["t1", "r1", "r2", "t2", "r3", "t3"]);
  });

  it("drops a blocked member's comments and the replies under them", () => {
    expect(
      ids(
        visibleComments(COMMENTS, {
          blockedUserIds: new Set(["alice"]),
          reportedIds: none,
        }),
      ),
    ).toEqual(["t2", "t3"]);
  });

  it("drops a blocked member's reply but keeps its thread", () => {
    expect(
      ids(
        visibleComments([COMMENTS[0]!, COMMENTS[1]!, COMMENTS[2]!], {
          blockedUserIds: new Set(["bob"]),
          reportedIds: none,
        }),
      ),
    ).toEqual(["t1", "r2"]);
  });

  it("drops a reported comment and the replies under it", () => {
    expect(
      ids(
        visibleComments(COMMENTS, {
          blockedUserIds: none,
          reportedIds: new Set(["t1"]),
        }),
      ),
    ).toEqual(["t2", "r3", "t3"]);
  });

  it("drops only the reported reply, not its thread", () => {
    expect(
      ids(
        visibleComments(COMMENTS, {
          blockedUserIds: none,
          reportedIds: new Set(["r3"]),
        }),
      ),
    ).toEqual(["t1", "r1", "r2", "t2", "t3"]);
  });
});
