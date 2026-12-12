import type { ReportReason } from "./moderation-api";

/**
 * The error codes that have words of their own under `moderation.errors.*`.
 * Every other code (`signedOut`, `profileRequired`, `cannotBlockSelf`,
 * `invalidInput`, `banned`, `serverError`, …) reads as `generic`: the
 * player can do nothing about it from the sheet but try again, and the app
 * reaches these screens only signed in with a profile.
 */
const CODES_WITH_WORDS = [
  "rateLimited",
  "targetNotFound",
  "cannotReportOwnContent",
  "detailsRequired",
  "detailsTooLong",
  "offline",
  "userNotFound",
] as const;

export type ModerationErrorKey =
  `moderation.errors.${(typeof CODES_WITH_WORDS)[number] | "generic"}`;

/**
 * The dictionary key of the words for a report or block failure.
 *
 * Produces one of moderation.errors.{rateLimited,targetNotFound,
 * cannotReportOwnContent,detailsRequired,detailsTooLong,offline,userNotFound,
 * generic}.
 */
export function moderationErrorKey(code: string): ModerationErrorKey {
  const known = CODES_WITH_WORDS.find((c) => c === code);
  return `moderation.errors.${known ?? "generic"}`;
}

/** The most details a report may carry, as the server counts them. */
export const REPORT_DETAILS_MAX_LENGTH = 1000;

/**
 * What is wrong with a report's details before it is sent, or `null`: the
 * server's own checks (details required for `other`, at most 1000
 * characters once trimmed), made on the device so the form says so without
 * a round trip and without cutting the text the player wrote.
 */
export function reportDetailsProblem(
  reason: ReportReason,
  details: string,
): "detailsRequired" | "detailsTooLong" | null {
  const trimmed = details.trim();
  if (reason === "other" && trimmed === "") return "detailsRequired";
  if (trimmed.length > REPORT_DETAILS_MAX_LENGTH) return "detailsTooLong";
  return null;
}
