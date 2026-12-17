/**
 * Avatar content check — decides whether an avatar image may be shown to
 * other members, before it is stored.
 *
 * @description
 * One function, {@link checkAvatarImage}, wraps the image-moderation service.
 * Callers see only a verdict (`passed`, `flagged`, `rate_limited`,
 * `unconfigured`) or an exception, never the service's name or its response,
 * so swapping the service touches this file alone. Outside production a stub
 * answers instead of the service ({@link avatarCheckMode}), so local
 * development and Preview deployments never call AWS.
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
 * @design Credentials through Vercel OIDC, under their own names
 * The client gets its AWS credentials from `awsCredentialsProvider`
 * (`@vercel/oidc-aws-credentials-provider`): the function exchanges the OIDC
 * token Vercel issues for each request for short-lived credentials of the IAM
 * role named in `AVATAR_CHECK_AWS_ROLE_ARN`, so no long-lived AWS secret is
 * stored anywhere. The role ARN itself is not a secret. The deprecated
 * `awsCredentialsProvider` of `@vercel/functions/oidc` is not used.
 * Configuration is `AVATAR_CHECK_AWS_ROLE_ARN` and `AVATAR_CHECK_AWS_REGION`,
 * passed to the client explicitly rather than read from `AWS_*`: Vercel
 * reserves those names and sets `AWS_REGION` to the region the function runs
 * in, which is not necessarily the region the service is used in. Explicit
 * credentials also keep the SDK from picking up any other ambient AWS
 * identity.
 *
 * Only the production deployment can assume the role. The role's trust
 * policy accepts a token only when its `sub` names this project's
 * `production` environment and its `aud` is the team's default audience, so
 * a Preview deployment is refused by AWS even if {@link avatarCheckMode}
 * misjudged it. The role, its trust policy and its permission (Rekognition
 * `DetectModerationLabels` alone) are defined in `infra/aws`.
 */
import {
  DetectModerationLabelsCommand,
  type ModerationLabel,
  RekognitionClient,
} from '@aws-sdk/client-rekognition';
import * as Sentry from '@sentry/nextjs';
import { awsCredentialsProvider } from '@vercel/oidc-aws-credentials-provider';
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
 *
 * "The whole call" includes fetching credentials: on a cold client the SDK
 * first exchanges the Vercel OIDC token with AWS STS for the role's
 * credentials. The SDK's `abortSignal` is passed too, but it is not known to
 * cut that exchange short, so the limit is kept by racing the call against a
 * timer rather than by the signal alone.
 */
const AVATAR_CHECK_TIMEOUT_MS = 5_000;

/** The values `AVATAR_CHECK_STUB` may take; anything else is an error. */
const AVATAR_CHECK_STUB_VALUES = ['passed', 'flagged', 'unavailable'] as const;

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

/**
 * What {@link checkAvatarImage} concluded.
 *
 * `unconfigured` means the check runs against the service (see
 * {@link avatarCheckMode}) but `AVATAR_CHECK_AWS_ROLE_ARN` or
 * `AVATAR_CHECK_AWS_REGION` is missing — a misconfigured production
 * deployment, always warned about in Sentry. Callers store the avatar
 * unchecked rather than refuse it, so shipping this code before the AWS side
 * is ready does not stop every upload; an unchecked avatar is not judged
 * `passed`, and the hourly cron judges it once the configuration is in place.
 * Local development and Preview never see `unconfigured`: they use the stub.
 */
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
 * Whether checks go to the moderation service or to the stub.
 *
 * `stub` only on evidence that this is not production: a build whose
 * `NODE_ENV` is not `production` (local development, tests), or a Vercel
 * deployment whose `VERCEL_ENV` is `preview` or `development`. Everything
 * else is `service`, including a production build with `VERCEL_ENV` unset or
 * set to something unexpected (hosted elsewhere, or a renamed environment):
 * defaulting to the service means a production deployment never lets avatars
 * through on a stub's say-so; at worst it reports `unconfigured`. Treating
 * only `VERCEL_ENV === 'production'` as production was not done, because a
 * production deployment missing that variable would then fall to the stub.
 *
 * Known limit: the decision reads environment variables only, so a local
 * development server pointed at the production database writes the stub's
 * "passed" onto production rows.
 */
export function avatarCheckMode(): 'service' | 'stub' {
  if (process.env.NODE_ENV !== 'production') return 'stub';
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'preview' || vercelEnv === 'development') return 'stub';
  return 'service';
}

/**
 * Judges whether an avatar may be shown to other members.
 *
 * `jpeg` must carry the same pixels that will be stored and displayed — the
 * caller's already resized and square-cropped avatar, re-encoded as JPEG —
 * so that the image shown is exactly the image judged. JPEG because the
 * service accepts only JPEG and PNG, not the WebP the avatar is stored as.
 *
 * In order:
 * 1. Against the service ({@link avatarCheckMode}), a missing
 *    `AVATAR_CHECK_AWS_ROLE_ARN` or `AVATAR_CHECK_AWS_REGION` returns
 *    `unconfigured` and warns in Sentry, before any budget is spent.
 *    `AVATAR_CHECK_STUB` is not read in this mode, so it can never turn a
 *    misconfigured production deployment into one that passes everything.
 * 2. The site-wide daily budget, then 3. the member's own limit
 *    (`rate_limited`). Both apply to the stub exactly as to the service: the
 *    stub replaces the AWS call and nothing else, so the budget-exhausted and
 *    `rate_limited` paths behave outside production as they do in it, and
 *    production runs no branch that was never exercised elsewhere.
 * 4. The stub answers from `AVATAR_CHECK_STUB`: unset or `passed` passes,
 *    `flagged` is flagged with the label `Stub`, `unavailable` throws (the
 *    upload is refused with `check_unavailable`, the cron counts the row as
 *    failed). Any other value throws too, so a typo does not silently pass
 *    every avatar. This lets every outcome be tried on Preview and locally;
 *    switching on the image's content instead was not done, as it hides how
 *    the outcome was chosen. No client or credentials are created.
 * 5. The service is called, abandoned after `AVATAR_CHECK_TIMEOUT_MS`.
 *
 * @throws {AvatarCheckBudgetExhaustedError} when the site-wide daily budget
 *   is spent (the service is not called).
 * @throws whatever the service call throws, the timeout, or the stub's
 *   `unavailable` and unknown values. Callers treat any throw as "could not
 *   be checked".
 */
export async function checkAvatarImage(
  jpeg: Buffer,
  budget: AvatarCheckBudget
): Promise<AvatarCheckResult> {
  const mode = avatarCheckMode();
  let service: { roleArn: string; region: string } | undefined;
  if (mode === 'service') {
    const roleArn = process.env.AVATAR_CHECK_AWS_ROLE_ARN;
    const region = process.env.AVATAR_CHECK_AWS_REGION;
    if (!roleArn || !region) {
      warnUnconfigured([
        !roleArn && 'AVATAR_CHECK_AWS_ROLE_ARN',
        !region && 'AVATAR_CHECK_AWS_REGION',
      ]);
      return { verdict: 'unconfigured' };
    }
    service = { roleArn, region };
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

  if (!service) return stubVerdict();

  const client = rekognitionClient(service.roleArn, service.region);
  const response = await withTimeout(AVATAR_CHECK_TIMEOUT_MS, (abortSignal) =>
    client.send(
      new DetectModerationLabelsCommand({
        Image: { Bytes: jpeg },
        MinConfidence: AVATAR_CHECK_MIN_CONFIDENCE,
      }),
      { abortSignal }
    )
  );

  const labels = rejectedLabelNames(response.ModerationLabels ?? []);
  return labels.length > 0 ? { verdict: 'flagged', labels } : { verdict: 'passed' };
}

/**
 * The stub's verdict, chosen by `AVATAR_CHECK_STUB` (see
 * {@link checkAvatarImage}, step 4). An empty value counts as unset, as an
 * `.env` line `AVATAR_CHECK_STUB=` reads.
 */
function stubVerdict(): AvatarCheckResult {
  const value = process.env.AVATAR_CHECK_STUB || 'passed';
  switch (value) {
    case 'passed':
      return { verdict: 'passed' };
    case 'flagged':
      return { verdict: 'flagged', labels: ['Stub'] };
    case 'unavailable':
      throw new Error('avatar check stub is unavailable (AVATAR_CHECK_STUB=unavailable)');
    default:
      throw new Error(
        `AVATAR_CHECK_STUB is "${value}"; expected one of ${AVATAR_CHECK_STUB_VALUES.join(', ')}`
      );
  }
}

/** The client {@link rekognitionClient} last built, with what it was built for. */
let cachedClient: { roleArn: string; region: string; client: RekognitionClient } | undefined;

/**
 * The Rekognition client for this role and region, built once and reused
 * while both stay the same.
 *
 * Reuse matters for cost and latency: the client keeps the role's
 * credentials until they expire, whereas a client per call would assume the
 * role through STS on every check. Building it lazily still works with
 * Vercel's OIDC token, which arrives on each request's
 * `x-vercel-oidc-token` header and cannot be read at module load: the
 * provider is only called when a request sends, inside that request.
 * `audience` is not passed, so the token carries the team's default
 * audience, which is what the role's trust policy expects.
 */
function rekognitionClient(roleArn: string, region: string): RekognitionClient {
  if (cachedClient?.roleArn === roleArn && cachedClient.region === region) {
    return cachedClient.client;
  }
  const client = new RekognitionClient({
    region,
    credentials: awsCredentialsProvider({ roleArn }),
  });
  cachedClient = { roleArn, region, client };
  return client;
}

/**
 * Runs `run`, rejecting after `ms` whether or not it honours the signal it is
 * given (the signal is aborted at the same moment). The timer is cleared once
 * either side settles, so a finished check leaves nothing scheduled.
 */
async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`avatar check timed out after ${ms} ms`);
      controller.abort(error);
      reject(error);
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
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
 * Raised whenever the check should use the service but cannot: every avatar
 * is then stored unchecked (`unconfigured`), which on a production
 * deployment needs fixing. Unconditional, because the mode already rules out
 * local development and Preview, which use the stub. `missing` carries the
 * variable names only, never values.
 */
function warnUnconfigured(missing: (string | false)[]): void {
  const names = missing.filter((name): name is string => Boolean(name));
  console.warn(`[avatar-check] avatars are stored unchecked; missing ${names.join(', ')}`);
  Sentry.captureMessage('avatar-check-unconfigured', {
    level: 'warning',
    extra: { missing: names },
  });
}
