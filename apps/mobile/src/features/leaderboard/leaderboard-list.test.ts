import { describe, expect, it } from "vitest";

import type { LeaderboardEntry, LeaderboardPage } from "./leaderboard-api";
import { appendPage, keyedRows, withoutPlayer } from "./leaderboard-list";

const entry = (
  rank: number,
  userId: string | null,
  self = false,
): LeaderboardEntry => ({
  rank,
  score: 10,
  incorrectAnswers: 0,
  timeTaken: 60,
  player: userId ? { userId, username: userId, displayName: null } : null,
  self,
});

const pageOf = (
  page: number,
  entries: LeaderboardEntry[],
): LeaderboardPage => ({
  page,
  pageSize: 3,
  totalCount: 6,
  entries,
  viewerEntry: null,
  viewerHidden: false,
});

describe("keyedRows", () => {
  it("keys a member by rank and id, the viewer by rank, and an anonymous row by its place", () => {
    const rows = keyedRows(
      pageOf(2, [entry(4, "u4"), entry(5, null, true), entry(5, null)]),
    );
    expect(rows.map((r) => r.key)).toEqual(["4:u4", "5:self", "5:p2.2"]);
  });
});

describe("appendPage", () => {
  it("adds the next page after the rows already drawn, skipping a row listed twice", () => {
    const first = keyedRows(pageOf(1, [entry(1, "u1"), entry(2, "u2")]));
    const rows = appendPage(first, pageOf(2, [entry(2, "u2"), entry(3, null)]));
    expect(rows.map((r) => r.key)).toEqual(["1:u1", "2:u2", "3:p2.1"]);
  });
});

describe("withoutPlayer", () => {
  it("drops the blocked member's row and keeps the anonymous ones", () => {
    const rows = keyedRows(
      pageOf(1, [entry(1, "u1"), entry(2, null), entry(3, "u3")]),
    );
    expect(withoutPlayer(rows, "u1").map((r) => r.key)).toEqual([
      "2:p1.1",
      "3:u3",
    ]);
  });
});
