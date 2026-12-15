/**
 * Avatar content check — decides whether an avatar image may be shown to
 * other members, before it is stored.
 *
 * @description
 * One function, {@link checkAvatarImage}, wraps the image-moderation service.
 * Callers see only a verdict (`passed`, `flagged`, `rate_limited`,
 * `unconfigured`) or an exception, never the service's name or its response,
 * so swapping the service touches this file alone.
 *
 * @design Amazon Rekognition `DetectModerationLabels`
 * It is an image-specific classifier that returns, besides sexual and violent
 * content, hate symbols and rude gestures — both of which an avatar can carry.
 * Options not taken:
 * - OpenAI's moderation endpoint is free and needs no SDK, but on images it
 *   judges only sexual, violence and self-harm; its hate category reads text
 *   input only (per OpenAI's own category table).
 * - Local models such as nsfwjs classify pornography alone, and would put a
 *   model into the Vercel function bundle.
 *
 * @design Credentials under their own names
 * `AVATAR_CHECK_AWS_ACCESS_KEY_ID`, `AVATAR_CHECK_AWS_SECRET_ACCESS_KEY` and
 * `AVATAR_CHECK_AWS_REGION`, passed to the client explicitly: Vercel reserves
 * the `AWS_*` names, and explicit credentials keep the SDK from picking up
 * any other ambient AWS identity.
 */
import {
  DetectModerationLabelsCommand,
  type ModerationLabel,
  RekognitionClient,
} from '@aws-sdk/client-rekognition';
import * as Sentry from '@sentry/nextjs';
import 'server-only';

import { RATE_LIMITS, checkRateLimit, countActionEventsInWindow } from '@/lib/security/rate-limit';

/**
 * Labels below this confidence (percent) are not returned by the service and
 * so cannot reject an avatar. 60 rather than the service's default of 50, so
 * a borderline guess does not refuse an honest upload; an image that slips
 * under it can still be reported by members.
 */
export const AVATAR_CHECK_MIN_CONFIDENCE = 60;

/**
 * Moderation labels that reject an avatar. A returned label rejects when its
 * own name or its parent's name is listed here, so a top-level category
 * (`Explicit`) covers every label filed under it.
 *
 * Deliberately not listed: swimwear and underwear, kissing, weapons, alcohol,
 * drugs, tobacco and gambling. Chess players' avatars legitimately include a
 * beach photo, a wedding picture, a fencing or hunting club, a toast at a
 * tournament dinner; rejecting those outright would refuse many honest
 * uploads. The rare one that crosses a line is handled the way other member
 * content is, through a content report and a moderator.
 */
export const AVATAR_CHECK_REJECTED_LABELS: ReadonlySet<string> = new Set([
  'Explicit',
  'Explicit Nudity',
  'Explicit Sexual Activity',
  'Sex Toys',
  'Non-Explicit Nudity',
  'Obstructed Intimate Parts',
  'Graphic Violence',
  'Visually Disturbing',
  'Hate Symbols',
  'Rude Gestures',
]);

/**
 * Site-wide number of checks allowed in any 24 hours, across all members.
 *
 * @design Third tier of the cost cap
 * Every check is billed per image. The route already limits uploads per
 * member (`RATE_LIMITS.uploadAvatar`) and this module limits checks per
 * member (`RATE_LIMITS.checkAvatar`), but per-member limits put no ceiling on
 * someone who registers many accounts. This budget does: at most about one
 * dollar a day, plus what the hourly cron re-check adds under its own cap.
 * It counts the same `check_avatar` events as the per-member limit, so it
 * needs no table of its own. Once spent, checks fail (and uploads are
 * refused) rather than letting unchecked avatars through — the same rule as a
 * service outage.
 */
export const AVATAR_CHECK_DAILY_BUDGET = 1000;

/**
 * The whole call, retries included, is abandoned after this long. An upload
 * waits on it, and a check that has not answered by then is treated like an
 * outage (the upload is refused, not stored unchecked).
 */
const AVATAR_CHECK_TIMEOUT_MS = 5_000;

/**
 * Thrown when {@link AVATAR_CHECK_DAILY_BUDGET} is spent. Callers treat it
 * like any other failed check, but it is an expected state rather than a
 * fault: the Sentry warning `avatar-check-budget-exhausted` has already been
 * raised here, so callers do not also report it as an exception.
 */
export class AvatarCheckBudgetExhaustedError extends Error {
  constructor() {
    super('avatar check daily budget exhausted');
    this.name = 'AvatarCheckBudgetExhaustedError';
  }
}

export type AvatarCheckResult =
  | { verdict: 'passed' }
  | { verdict: 'flagged'; labels: string[] }
  | { verdict: 'unconfigured' }
  | { verdict: 'rate_limited' };

/**
 * Whose allowance a check spends. A member's upload passes `{ userId }` and
 * is held to `RATE_LIMITS.checkAvatar`; the cron re-check passes `'cron'`,
 * records no event and is held only to the site-wide budget, because it
 * already caps itself per run.
 */
export type AvatarCheckBudget = { userId: string } | 'cron';

/**
 * Judges whether an avatar may be shown to other members.
 *
 * `jpeg` must carry the same pixels that will be stored and displayed — the
 * caller's already resized and square-cropped avatar, re-encoded as JPEG —
 * so that the image shown is exactly the image judged. JPEG because the
 * service accepts only JPEG and PNG, not the WebP the avatar is stored as.
 *
 * Returns `unconfigured` when any credential is missing (local development
 * and Preview deployments), warning in Sentry only on the production
 * deployment, where that is a misconfiguration. Returns `rate_limited` when
 * the member has spent `RATE_LIMITS.checkAvatar`. In both of those cases the
 * service is not called.
 *
 * @throws {AvatarCheckBudgetExhaustedError} when the site-wide daily budget
 *   is spent (the service is not called).
 * @throws whatever the service call throws, including the timeout. Callers
 *   treat any throw as "could not be checked".
 */
export async function checkAvatarImage(
  jpeg: Buffer,
  budget: AvatarCheckBudget
): Promise<AvatarCheckResult> {
  const accessKeyId = process.env.AVATAR_CHECK_AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AVATAR_CHECK_AWS_SECRET_ACCESS_KEY;
  const region = process.env.AVATAR_CHECK_AWS_REGION;
  if (!accessKeyId || !secretAccessKey || !region) {
    warnUnconfiguredInProduction({ accessKeyId, secretAccessKey, region });
    return { verdict: 'unconfigured' };
  }

  // Site-wide budget first, so a spent budget refuses without recording a
  // per-member event that no check followed.
  const usedToday = await countActionEventsInWindow(RATE_LIMITS.checkAvatar);
  if (usedToday >= AVATAR_CHECK_DAILY_BUDGET) {
    Sentry.captureMessage('avatar-check-budget-exhausted', {
      level: 'warning',
      extra: { budget: AVATAR_CHECK_DAILY_BUDGET, used: usedToday },
    });
    throw new AvatarCheckBudgetExhaustedError();
  }

  // A member's check records a `check_avatar` event, which is also what the
  // site-wide count above sums. The cron records none.
  if (budget !== 'cron') {
    const limited = await checkRateLimit(budget.userId, RATE_LIMITS.checkAvatar);
    if ('error' in limited) {
      return { verdict: 'rate_limited' };
    }
  }

  const client = new RekognitionClient({
    region,
    credentials: { accessKeyId, secretAccessKey },
  });
  const response = await client.send(
    new DetectModerationLabelsCommand({
      Image: { Bytes: jpeg },
      MinConfidence: AVATAR_CHECK_MIN_CONFIDENCE,
    }),
    { abortSignal: AbortSignal.timeout(AVATAR_CHECK_TIMEOUT_MS) }
  );

  const labels = rejectedLabelNames(response.ModerationLabels ?? []);
  return labels.length > 0 ? { verdict: 'flagged', labels } : { verdict: 'passed' };
}

/**
 * The names from {@link AVATAR_CHECK_REJECTED_LABELS} that the returned
 * labels hit, each once: a label's own name when listed, otherwise its
 * parent's. Only label names leave this module; scores and the image do not.
 */
function rejectedLabelNames(returned: ModerationLabel[]): string[] {
  const hits = new Set<string>();
  for (const label of returned) {
    if (label.Name && AVATAR_CHECK_REJECTED_LABELS.has(label.Name)) {
      hits.add(label.Name);
    } else if (label.ParentName && AVATAR_CHECK_REJECTED_LABELS.has(label.ParentName)) {
      hits.add(label.ParentName);
    }
  }
  return [...hits];
}

/**
 * Missing credentials are expected locally and on Preview deployments, where
 * avatars are stored unchecked on purpose. On the production deployment they
 * mean every avatar is going up unchecked, so that alone is raised in Sentry.
 */
function warnUnconfiguredInProduction(values: Record<string, string | undefined>): void {
  if (process.env.NODE_ENV !== 'production' || process.env.VERCEL_ENV !== 'production') {
    return;
  }
  // Variable names only; the values are credentials.
  const missing = [
    !values.accessKeyId && 'AVATAR_CHECK_AWS_ACCESS_KEY_ID',
    !values.secretAccessKey && 'AVATAR_CHECK_AWS_SECRET_ACCESS_KEY',
    !values.region && 'AVATAR_CHECK_AWS_REGION',
  ].filter(Boolean);
  console.warn(`[avatar-check] avatars are stored unchecked; missing ${missing.join(', ')}`);
  Sentry.captureMessage('avatar-check-unconfigured', {
    level: 'warning',
    extra: { missing },
  });
}
