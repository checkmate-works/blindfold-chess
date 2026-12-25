import { describe, expect, it } from "vitest";

import type { TopicPost } from "./topics-api";
import { visibleTopicPosts } from "./visible-topic-posts";

const post = (id: string, userId: string | null): TopicPost => ({
  id,
  body: "",
  createdAt: "2026-12-18T09:00:00.000Z",
  edited: false,
  self: userId === null,
  author:
    userId === null
      ? null
      : { userId, username: userId, displayName: null, avatarUrl: null },
  likeCount: 0,
  liked: false,
  checked: true,
  topicKind: "squares",
  topicKey: "e4",
  topicName: null,
  replyCount: 0,
  replyPermission: "everyone",
});

describe("visibleTopicPosts", () => {
  it("takes off the posts reported and the authors blocked on this screen", () => {
    const posts = [
      post("a", "u1"),
      post("b", "u2"),
      post("c", "u1"),
      post("d", null),
    ];
    expect(
      visibleTopicPosts(posts, {
        blockedUserIds: new Set(["u2"]),
        reportedIds: new Set(["c"]),
      }).map((p) => p.id),
    ).toEqual(["a", "d"]);
  });
});
