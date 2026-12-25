import {
  type ChallengeAnswerResponse,
  type ChallengeStartFailure,
  FINISH_FAILURE_RESEND_DELAYS_MS,
  FINISH_MAX_PENDING_RESENDS,
  FINISH_PENDING_RESEND_MARGIN_MS,
  type RemoteChallengePort,
} from "@blindfold-chess/features/challenge-attempt";
import { isExpInfo } from "@blindfold-chess/features/exp";
import type {
  MobileChallengeResultSummary,
  MobileFinishResponse,
  MobileLeaderboardPlacement,
} from "@blindfold-chess/features/mobile-api";
import type { ChallengeMenuType } from "@blindfold-chess/features/practice-registry";

import { callMobileApi, errorCodeOf } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import { RANK_PERIODS } from "../records/records-api";

// A 2xx is not proof of a JSON body from our API: a captive portal or a
// proxy can answer with an HTML page and a 200. Every body below is read
// with `response.json().catch(() => undefined)` and checked for the fields
// this module uses before it is trusted; a body that fails the check is
// handled like a failed request. Letting `json()` reject instead would leave
// the caller's promise unhandled — the challenge gate has no `.catch`, so it
// would sit on its loading state for good.

/** `{ sequence, question }`; the question's own shape is the menu's business. */
function isQuestionSlot(v: unknown): boolean {
  return isRecord(v) && typeof v.sequence === "number" && "question" in v;
}

function isBeginBody<Q>(
  v: unknown,
): v is { attemptId: string; first: { sequence: number; question: Q } } {
  return (
    isRecord(v) && typeof v.attemptId === "string" && isQuestionSlot(v.first)
  );
}

function isAnswerResponse<Q>(v: unknown): v is ChallengeAnswerResponse<Q> {
  if (!isRecord(v)) return false;
  if (v.status === "expired" || v.status === "rejected") return true;
  return (
    v.status === "accepted" &&
    typeof v.correct === "boolean" &&
    typeof v.elapsedMs === "number" &&
    (v.feedbackExtensionMs === undefined ||
      typeof v.feedbackExtensionMs === "number") &&
    (v.next === null || isQuestionSlot(v.next))
  );
}

export type BeginResult<Q> =
  | { kind: "recorded"; attemptId: string; remote: RemoteChallengePort<Q> }
  /** Plays locally, unrecorded: no backend, or banned. */
  | { kind: "unrecorded" }
  | { kind: "error"; reason: ChallengeStartFailure };

/**
 * Starts a recorded challenge through the mobile API — the app's
 * counterpart of the web's `useChallengeAttempt` start. The returned port
 * plugs into the shared session hooks' remote mode: the server supplies and
 * grades every question.
 *
 * Never rejects. A 2xx whose body is not JSON, or lacks a string
 * `attemptId` and a `first` question with a numeric `sequence`, resolves to
 * `{ kind: "error", reason: "failed" }`, the same as an unreachable server.
 *
 * The port's `submitAnswer` is the one exception, on purpose: it throws on a
 * failed request and on a 2xx it cannot read (not JSON, or not one of the
 * `accepted` / `expired` / `rejected` shapes), because the shared session
 * hook retries a thrown answer and ends the run as `remoteFailed` after the
 * last attempt. Returning a value there would skip the retries.
 */
export async function beginChallenge<Q>(
  menuType: ChallengeMenuType,
  settings: unknown,
): Promise<BeginResult<Q>> {
  const response = await callMobileApi("/challenges", {
    method: "POST",
    body: { menuType, settings },
  });
  if (response === "unavailable") return { kind: "unrecorded" };
  // Only a player the app shows as signed in starts here, so this means the
  // session could not be confirmed (it ended, or its refresh got no answer).
  if (response === "signedOut") {
    return { kind: "error", reason: "sessionExpired" };
  }
  if (response === "offline") return { kind: "error", reason: "failed" };
  if (!response.ok) {
    const code = await errorCodeOf(response);
    if (code === "banned") return { kind: "unrecorded" };
    return {
      kind: "error",
      reason: code === "rateLimited" ? "rateLimited" : "failed",
    };
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (!isBeginBody<Q>(body)) return { kind: "error", reason: "failed" };
  const { attemptId } = body;
  return {
    kind: "recorded",
    attemptId,
    remote: {
      first: body.first,
      // Throws on a failed request or an unreadable 2xx: the session hook
      // retries a thrown answer a few times (the server replays a resent
      // answer), then ends the run as `remoteFailed`.
      submitAnswer: async (sequence, answer) => {
        const result = await callMobileApi(`/challenges/${attemptId}/answers`, {
          method: "POST",
          body: { sequence, answer },
        });
        if (typeof result === "string" || !result.ok) {
          throw new Error(
            `answer not delivered (${typeof result === "string" ? result : result.status})`,
          );
        }
        const answerBody: unknown = await result.json().catch(() => undefined);
        if (!isAnswerResponse<Q>(answerBody)) {
          throw new Error(`answer response unreadable (${result.status})`);
        }
        return answerBody;
      },
    },
  };
}

/**
 * What the web's result page shows of a recorded run beyond its score: the
 * EXP card and the "Your record" card, plus the player's places on the run's
 * leaderboard. The server builds it as the shared wire type, so a field added
 * there reaches this one too. `leaderboardKey` alone stays optional: a server
 * from before it sent one leaves it out, and the parser fills `placements`
 * with `[]` in the same case.
 */
export type ChallengeResultSummary = Omit<
  MobileChallengeResultSummary,
  "leaderboardKey"
> & { leaderboardKey?: string };

export type LeaderboardPlacement = MobileLeaderboardPlacement;

export type FinishResult =
  | {
      kind: "recorded";
      grantedRanks: { slug: string }[];
      /** `null` when the server could not read it; the run is recorded. */
      summary: ChallengeResultSummary | null;
    }
  | { kind: "notRecorded" }
  | { kind: "failed" };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The server's {@link MobileFinishResponse} as far as this client reads it.
 * The summary is the client's own looser {@link ChallengeResultSummary}
 * (`leaderboardKey` may be absent), and a refusal keeps no `error` code:
 * every refusal ends the same way, as `notRecorded`.
 */
type FinishBody =
  | Extract<MobileFinishResponse, { status: "pending" }>
  | (Omit<Extract<MobileFinishResponse, { success: true }>, "summary"> & {
      summary: ChallengeResultSummary | null;
    })
  | Omit<Extract<MobileFinishResponse, { success: false }>, "error">;

/** The finish body, or undefined when it is not one this client can act on. */
function readFinishBody(v: unknown): FinishBody | undefined {
  if (!isRecord(v)) return undefined;
  if (v.status === "pending") {
    return typeof v.remainingMs === "number"
      ? { status: "pending", remainingMs: v.remainingMs }
      : undefined;
  }
  if (v.status !== "done") return undefined;
  if (v.success === false) return { status: "done", success: false };
  if (v.success !== true || !Array.isArray(v.grantedRanks)) return undefined;
  return {
    status: "done",
    success: true,
    // A rank entry without a slug cannot be shown; drop it, keep the rest.
    grantedRanks: v.grantedRanks.filter(
      (r: unknown): r is { slug: string } =>
        isRecord(r) && typeof r.slug === "string",
    ),
    summary: readSummary(v.summary),
  };
}

const isOptionalNumber = (v: unknown) =>
  v === undefined || typeof v === "number";

/**
 * The finish body's `summary`, or `null` when it is missing or not one this
 * client can draw — the record is already saved, so an unreadable summary
 * only leaves its two cards out.
 */
export function readSummary(v: unknown): ChallengeResultSummary | null {
  if (!isRecord(v) || typeof v.menuType !== "string") return null;
  const { exp, record } = v;
  // Every field of `ExpInfo`, `totalExp` included even though no card draws
  // it yet: unlike `placements`, it is no concession to older servers, since
  // the server has sent `summary.exp` as the full `ExpInfo` from the first
  // release that sent a summary at all.
  const expOk = exp === null || isExpInfo(exp);
  const recordOk =
    isRecord(record) &&
    (record.status === "first" ||
      record.status === "new-best" ||
      record.status === "none") &&
    isOptionalNumber(record.currentScore) &&
    isOptionalNumber(record.previousBestScore) &&
    isOptionalNumber(record.previousLastScore) &&
    isOptionalNumber(record.diffFromLast);
  if (!expOk || !recordOk) return null;
  return {
    exp,
    record: record as ChallengeResultSummary["record"],
    menuType: v.menuType,
    leaderboardKey:
      typeof v.leaderboardKey === "string" ? v.leaderboardKey : undefined,
    placements: readPlacements(v.placements),
  };
}

/**
 * The summary's placements, keeping only the entries this client can draw.
 * They are an extra on the record card, so a malformed list drops entries
 * rather than the whole summary.
 */
function readPlacements(v: unknown): LeaderboardPlacement[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p: unknown) => {
    if (!isRecord(p) || typeof p.rank !== "number") return [];
    const period = RANK_PERIODS.find((r) => r === p.period);
    return period ? [{ period, rank: p.rank }] : [];
  });
}

/**
 * What an attempt id may look like before it is put into a request path.
 *
 * The result screens read `attemptId` from their route params, and a route
 * param is whatever a `blindfold-chess://…/result?attemptId=…` link says, not
 * only what this app's own session screen passed. `finishChallenge` runs on
 * mount with the member's bearer token, so an id such as
 * `../members/<name>/follow?x=` would turn the finish call into a POST to
 * another endpoint in the member's name. The server's ids are UUIDs; letters,
 * digits, `-` and `_` cover them and leave out everything that can change
 * which path or query a URL names (`.`, `/`, `?`, `#`, `%`, `\`).
 */
const ATTEMPT_ID_SHAPE = /^[A-Za-z0-9_-]+$/;

/**
 * Finishes a recorded challenge, as the web's `useChallengeResultSave`
 * does: resend while the server says `pending` (its clock has not run out
 * yet), and on a failed request with backoff. Finish is idempotent, so
 * resending is safe.
 *
 * Never rejects. A 2xx whose body is not JSON or not a `pending` / `done`
 * body counts as a failed request — resent with the same backoff, then
 * `{ kind: "failed" }` — since a captive portal or proxy page can be gone
 * by a later try, and resending finish is safe.
 *
 * An id that is not shaped like one (`ATTEMPT_ID_SHAPE`) is `failed` without
 * a request.
 */
export async function finishChallenge(
  attemptId: string,
): Promise<FinishResult> {
  if (!ATTEMPT_ID_SHAPE.test(attemptId)) return { kind: "failed" };
  let pending = 0;
  let failures = 0;
  for (;;) {
    const response = await callMobileApi(`/challenges/${attemptId}/finish`, {
      method: "POST",
    });
    if (response === "signedOut") return { kind: "failed" };
    const body =
      typeof response === "string" || !response.ok
        ? undefined
        : readFinishBody(await response.json().catch(() => undefined));
    if (body === undefined) {
      if (failures >= FINISH_FAILURE_RESEND_DELAYS_MS.length)
        return { kind: "failed" };
      await wait(FINISH_FAILURE_RESEND_DELAYS_MS[failures++]);
      continue;
    }
    if (body.status === "pending") {
      if (pending >= FINISH_MAX_PENDING_RESENDS) return { kind: "failed" };
      pending += 1;
      await wait(body.remainingMs + FINISH_PENDING_RESEND_MARGIN_MS);
      continue;
    }
    if (body.success)
      return {
        kind: "recorded",
        grantedRanks: body.grantedRanks,
        summary: body.summary,
      };
    return { kind: "notRecorded" };
  }
}
