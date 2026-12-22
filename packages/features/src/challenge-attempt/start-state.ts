import type { RemoteChallengePort } from "./types";

/**
 * What a session is mounted with once its start is settled: a server-run
 * attempt for a signed-in player, or none for a run that is played on the
 * device only and not recorded (a guest, a banned account).
 */
export type ChallengeAttemptReady<TQuestion> =
  | { attemptId: string; remote: RemoteChallengePort<TQuestion> }
  | { attemptId: null; remote: undefined };

/**
 * Why a start failed, as far as the player can act on it. `rateLimited` is
 * told apart because trying again at once cannot work and the connection is
 * not at fault; `sessionExpired` because the fix is to sign in again;
 * everything else (no answer, an outage, a refused request) is `failed`.
 *
 * `sessionExpired` is a failure, not an unrecorded run: only a player shown as
 * signed in gets a server-run start, so letting them play on as a guest would
 * cost them a run they believe is being recorded.
 */
export type ChallengeStartFailure = "rateLimited" | "sessionExpired" | "failed";

/** The start of a challenge, from the request to the session it mounts. */
export type ChallengeStartState<TQuestion> =
  | { status: "loading" }
  | ({ status: "ready" } & ChallengeAttemptReady<TQuestion>)
  | { status: "error"; reason: ChallengeStartFailure; retry: () => void };
