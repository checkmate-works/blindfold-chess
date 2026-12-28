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
