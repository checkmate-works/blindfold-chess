import {
  MOBILE_SHARED_GAMES_SORTS,
  type MobileLeaderboardPlayer,
  type MobileSharedGameDetail,
  type MobileSharedGameSummary,
  type MobileSharedGamesSort,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi, errorCodeOf } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import { WEB_ORIGIN } from "../../lib/web-pages";

/**
 * Shared Games (みんなの対局): reading the games members published, as the
 * signed-in member may see them (`/api/mobile/v1/games/shared`, and one
 * member's under `/api/mobile/v1/members/[username]/games`).
 *
 * The server sends a game of another member only when its title and
 * description have passed the text check, its author is a member the app can
 * name (a game published without an account is never sent: its author could
 * not be blocked), neither side has blocked the other, and the viewer has no
 * open report on it. The viewer's own games come whether checked or not
 * (`self: true`, `checked: false` until the check passes), so a game does not
 * look gone right after it is published. Every answer is read again on each
 * look and never kept on the device: it is other members' content, and each
 * reading must reflect the blocks, reports and removals made since.
 *
 * Every call resolves, never rejects.
 */

export type SharedGameSummary = MobileSharedGameSummary;
export type SharedGameDetail = MobileSharedGameDetail;
export type SharedGamesSort = MobileSharedGamesSort;
export const SHARED_GAMES_SORTS = MOBILE_SHARED_GAMES_SORTS;

/** One page of a list, as the app keeps it. */
export type SharedGamesPage = {
  games: SharedGameSummary[];
  /** 1-based. */
  page: number;
  hasMore: boolean;
};

/**
 * Why a list has no page to show:
 * - `signUp` — signed out, or signed in without a username (401, 403
 *   `profileRequired`): the list is for registered members, so the screen
 *   offers what is missing.
 * - `notFound` — one member's games only: the server will not show the viewer
 *   this member (unknown, private, suspended, or a block either way), as on
 *   their profile. Never why.
 * - `failed` — anything else (offline, suspended, a server error, a body of
 *   the wrong shape).
 */
export type SharedGamesFailure = "signUp" | "notFound" | "failed";

function asPlayer(value: unknown): MobileLeaderboardPlayer | null {
  if (!isRecord(value)) return null;
  const { userId, username, displayName } = value;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return null;
  }
  const avatarUrl =
    typeof value.avatarUrl === "string" ? value.avatarUrl : null;
  return { userId, username, displayName, avatarUrl };
}

const isSide = (v: unknown): v is "white" | "black" =>
  v === "white" || v === "black";
const isResult = (v: unknown): v is "win" | "loss" | "draw" =>
  v === "win" || v === "loss" || v === "draw";

/**
 * One game of an answer, or `null` when it is not of the expected shape.
 *
 * The game and its author are rebuilt from the fields the app draws, as a
 * comment and its author are: a field the server may add later is not
 * carried over, so nothing of another member reaches a component but what
 * passed a check. Another member's game needs an author the row can name
 * (and Block); the viewer's own carries none, and one sent anyway is
 * dropped.
 */
export function asSharedGameSummary(value: unknown): SharedGameSummary | null {
  if (!isRecord(value)) return null;
  const v = value;
  if (
    typeof v.id !== "string" ||
    typeof v.title !== "string" ||
    (v.description !== null && typeof v.description !== "string") ||
    typeof v.createdAt !== "string" ||
    !isSide(v.playerColor) ||
    !isResult(v.result) ||
    typeof v.engineKind !== "string" ||
    typeof v.engineElo !== "number" ||
    typeof v.moveCount !== "number" ||
    (v.cleanRate !== null && typeof v.cleanRate !== "number") ||
    (v.openingName !== null && typeof v.openingName !== "string") ||
    typeof v.likeCount !== "number" ||
    typeof v.liked !== "boolean" ||
    typeof v.self !== "boolean" ||
    typeof v.checked !== "boolean"
  ) {
    return null;
  }
  const author = v.self ? null : asPlayer(v.author);
  if (!v.self && author === null) return null;
  return {
    id: v.id,
    title: v.title,
    description: v.description,
    createdAt: v.createdAt,
    playerColor: v.playerColor,
    result: v.result,
    engineKind: v.engineKind,
    engineElo: v.engineElo,
    moveCount: v.moveCount,
    // Absent from a server that predates it: null then, as for a game with
    // no moves set up, so the row counts the whole game rather than going
    // missing.
    setupPlies: isCount(v.setupPlies) && v.setupPlies > 0 ? v.setupPlies : null,
    cleanRate: v.cleanRate,
    openingName: v.openingName,
    likeCount: v.likeCount,
    liked: v.liked,
    author,
    self: v.self,
    checked: v.checked,
    // Absent from a server that predates comments, and left absent then (and
    // for anything but a count), so the row shows no figure rather than a 0
    // that is not known to be true.
    ...(isCount(v.commentCount) ? { commentCount: v.commentCount } : {}),
  };
}

/** A whole, non-negative number: a count the server sent. */
function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/**
 * A published game with its moves and records, or `null` when the summary's
 * fields or the moves are not of the expected shape. The records stay
 * `unknown`: the review checks each and drops one it cannot read without
 * failing the game.
 */
export function asSharedGameDetail(value: unknown): SharedGameDetail | null {
  const summary = asSharedGameSummary(value);
  if (!summary || !isRecord(value)) return null;
  const { moves, startingFen } = value;
  if (
    !Array.isArray(moves) ||
    !moves.every((m) => typeof m === "string") ||
    (startingFen !== null && typeof startingFen !== "string")
  ) {
    return null;
  }
  return {
    ...summary,
    moves: moves as string[],
    startingFen,
    operationLogs: Array.isArray(value.operationLogs)
      ? (value.operationLogs as unknown[])
      : null,
    operationTotals: value.operationTotals ?? null,
    playSettings: value.playSettings ?? null,
    playSettingsLog: Array.isArray(value.playSettingsLog)
      ? (value.playSettingsLog as unknown[])
      : null,
  };
}

async function readPage(
  path: string,
): Promise<SharedGamesPage | SharedGamesFailure> {
  const response = await callMobileApi(path);
  if (response === "signedOut") return "signUp";
  if (typeof response === "string") return "failed";
  if (response.status === 403) {
    return (await errorCodeOf(response)) === "profileRequired"
      ? "signUp"
      : "failed";
  }
  // By its code: a server older than the route answers 404 too, with none,
  // and that says nothing about the member.
  if (response.status === 404) {
    return (await errorCodeOf(response)) === "notFound" ? "notFound" : "failed";
  }
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  if (
    !isRecord(body) ||
    !Array.isArray(body.games) ||
    typeof body.page !== "number" ||
    typeof body.hasMore !== "boolean"
  ) {
    return "failed";
  }
  return {
    // A game missing a field is dropped rather than failing the page.
    games: body.games.flatMap((g) => asSharedGameSummary(g) ?? []),
    page: body.page,
    hasMore: body.hasMore,
  };
}

/**
 * One page of every member's published games the viewer may see,
 * in `sort` order (`GET /games/shared`), the opening names in `locale`: the
 * opening book's names are translated on the server, which holds them.
 */
export function fetchSharedGamesPage(params: {
  sort: SharedGamesSort;
  page: number;
  locale: string;
}): Promise<SharedGamesPage | SharedGamesFailure> {
  const query = new URLSearchParams({
    sort: params.sort,
    page: String(params.page),
    locale: params.locale,
  });
  return readPage(`/games/shared?${query.toString()}`);
}

/**
 * One page of the viewer's own published games, newest first
 * (`GET /games/shared/mine`), whether their text has been checked yet or not.
 */
export function fetchOwnSharedGamesPage(params: {
  page: number;
  locale: string;
}): Promise<SharedGamesPage | SharedGamesFailure> {
  const query = new URLSearchParams({
    page: String(params.page),
    locale: params.locale,
  });
  return readPage(`/games/shared/mine?${query.toString()}`);
}

/**
 * One page of the games `username` published, newest first
 * (`GET /members/[username]/games`), as the viewer may see them: on their own
 * name, those whose text is not checked yet too. `notFound` when the viewer
 * may not be shown the member.
 */
export function fetchMemberSharedGames(
  username: string,
  params: { page: number; locale: string },
): Promise<SharedGamesPage | SharedGamesFailure> {
  const query = new URLSearchParams({
    page: String(params.page),
    locale: params.locale,
  });
  return readPage(
    `/members/${encodeURIComponent(username)}/games?${query.toString()}`,
  );
}

/**
 * One published game with its moves and records (`GET /games/shared/[id]`).
 * `notFound` (404) when the server will not show it to this viewer: it was
 * withdrawn or removed, its author is blocked either way, the viewer reported
 * it, or its text is not checked yet and it is not the viewer's. `failed`
 * for anything else, signed out included (the page is closed then).
 */
export async function fetchSharedGame(
  id: string,
  locale: string,
): Promise<SharedGameDetail | "notFound" | "failed"> {
  const response = await callMobileApi(
    `/games/shared/${encodeURIComponent(id)}?locale=${encodeURIComponent(locale)}`,
  );
  if (typeof response === "string") return "failed";
  if (response.status === 404) return "notFound";
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  return asSharedGameDetail(body) ?? "failed";
}

/**
 * The game's page on the web, in the app's language: what Share hands the
 * OS's share sheet. Whoever it is shared with may not have the app, so the
 * address is the web's; the app itself never opens it (the game's page in
 * the app is the app's own screen).
 */
export function sharedGameWebUrl(id: string, locale: string): string {
  return `${WEB_ORIGIN}/${locale}/games/shared/${encodeURIComponent(id)}`;
}

/**
 * The engine's name as the web prints it. A game published on the web may
 * have been played against Maia rather than Stockfish; either is named with
 * its Elo (`engineElo`), never as Stockfish's skill level, which a Maia game
 * does not have. A kind this list does not know is shown as sent.
 */
export function engineDisplayName(kind: string): string {
  switch (kind) {
    case "stockfish":
      return "Stockfish";
    case "maia":
      return "Maia";
    default:
      return kind;
  }
}
