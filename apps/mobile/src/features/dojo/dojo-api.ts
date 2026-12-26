import {
  isRankSlug,
  type EarnedRankSlug,
  type ExamProblemKind,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";
import {
  examProblemSegment,
  parseMobileDojoExamResponse,
  parseMobileDojoResponse,
  parseMobileDojoStepsResponse,
  type ChallengeBestScore,
  type ExamAnswer,
  type MobileDojoExamResponse,
  type MobileDojoStepsResponse,
} from "@blindfold-chess/features/dojo-journey";

import {
  readMobileJson,
  type MobileReadFailure,
} from "../../auth/read-mobile-json";

export type DojoProgress = {
  /** The ranks the account holds, as granted (not the ladder below the top). */
  readonly achievedRanks: readonly RankSlug[];
  readonly bestScores: readonly ChallengeBestScore[];
  /** Step keys (`guide:…`, `exam:…`) the server has recorded for the user. */
  readonly completedSteps: readonly string[];
};

export type DojoApiError = MobileReadFailure;

// Every body is read with `json().catch(() => undefined)` and checked by the
// shared parsers: a 2xx from a captive portal or a proxy is not proof of a
// body from our API, and a malformed one is treated like a failed request.

/** `GET /dojo`: the ranks held, best scores and completed steps. */
export async function fetchDojoProgress(): Promise<
  DojoProgress | DojoApiError
> {
  const result = await readMobileJson("/dojo");
  if ("error" in result) return { error: result.error };
  const body = parseMobileDojoResponse(result.body);
  if (!body) return { error: "serverError" };
  return {
    achievedRanks: body.achievedRanks.filter(isRankSlug),
    bestScores: body.bestScores,
    completedSteps: body.completedSteps,
  };
}

/**
 * `POST /dojo/steps`: reports guide pages read. The caller keeps at most
 * `DOJO_STEPS_MAX` keys per request; the server answers for every key, as
 * recorded (`completed`, including ones recorded before) or refused
 * (`rejected`).
 */
export async function postGuideSteps(
  steps: readonly string[],
): Promise<MobileDojoStepsResponse | DojoApiError> {
  const result = await readMobileJson("/dojo/steps", {
    method: "POST",
    body: { steps },
  });
  if ("error" in result) return { error: result.error };
  const body = parseMobileDojoStepsResponse(result.body);
  return body ?? { error: "serverError" };
}

/**
 * `POST /dojo/exams/<exam>/<problem>`: sends the raw answer (the recreated
 * FEN, or the player's moves in SAN) for the server to grade. The app never
 * sends a verdict; the server decides the pass and whether it is recorded.
 */
export async function submitExamProblem(
  exam: EarnedRankSlug,
  problem: ExamProblemKind,
  answer: ExamAnswer,
): Promise<MobileDojoExamResponse | DojoApiError> {
  const result = await readMobileJson(
    `/dojo/exams/${exam}/${examProblemSegment(problem)}`,
    { method: "POST", body: answer },
  );
  if ("error" in result) return { error: result.error };
  const body = parseMobileDojoExamResponse(result.body);
  return body ?? { error: "serverError" };
}
