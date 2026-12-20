/**
 * Text Content Check (投稿文の自動検査) — judges whether a member's text may
 * be shown to other members.
 *
 * @description
 * One function, {@link checkText}, wraps the text-moderation service.
 * Callers see only a verdict (`passed`, `flagged`, `unconfigured`) or an
 * exception, never the service's name or its response, so swapping the
 * service touches this file alone. It has the same shape as the avatar
 * check (`checkAvatarImage`). Outside production a stub answers instead of
 * the service (`contentCheckMode`), so local development and Preview
 * deployments never call AWS.
 *
 * @design Amazon Bedrock Guardrails `ApplyGuardrail`, as a sensor
 * The guardrail is configured to detect only (no blocking), with all five
 * content filter categories at strength HIGH, so it reports a confidence for
 * every category on every text. Which confidence is enough to flag a text is
 * decided here, in {@link TEXT_CHECK_FLAGS_FROM}: the policy then sits next to
 * its tests and the evaluation that chose it, and changing it needs no
 * Terraform apply. Setting the strength and the block action on the
 * guardrail itself was not done: the policy would live in `infra/` apart
 * from the code and could not be tested.
 *
 * It classifies Japanese, English, Spanish and other languages members post
 * in. Options not taken:
 * - Amazon Comprehend's toxicity detection reads English only.
 * - OpenAI's moderation endpoint needs an API key to be stored and adds
 *   another company that processes members' texts.
 * - Classifying with an LLM prompt does not give the same verdict for the
 *   same text every time, and the post's own text could act as an
 *   instruction to the classifier.
 *
 * The guardrail uses cross-Region inference (a guardrail profile, which its
 * Standard tier requires): a text sent to `TEXT_CHECK_AWS_REGION` may be
 * processed in another AWS region of the same geography (for the default
 * `us-east-1`, another US region).
 *
 * @design Credentials through Vercel OIDC, under their own names
 * The client gets its AWS credentials from `awsCredentialsProvider`
 * (`@vercel/oidc-aws-credentials-provider`), exchanging the OIDC token
 * Vercel issues for each request for short-lived credentials of the role in
 * `TEXT_CHECK_AWS_ROLE_ARN`, so no long-lived AWS secret is stored. The role
 * is the text check's own (it may call `ApplyGuardrail` on this guardrail
 * only), and only the production deployment can assume it. The variables
 * avoid the `AWS_*` prefix because Vercel reserves it and sets `AWS_REGION`
 * to the function's own region. The role, the guardrail and its version are
 * defined in `infra/aws`.
 *
 * @design Every call is paid for out of a daily budget
 * Before the service is called the text's units are reserved from the day's
 * budget (`text-check-budget.ts`); a call that would cross it is never
 * started, and {@link TextCheckBudgetExhaustedError} is thrown instead.
 */
import {
  ApplyGuardrailCommand,
  BedrockRuntimeClient,
  type GuardrailAssessment,
  type GuardrailContentFilterConfidence,
} from '@aws-sdk/client-bedrock-runtime';
import * as Sentry from '@sentry/nextjs';
import { awsCredentialsProvider } from '@vercel/oidc-aws-credentials-provider';
import 'server-only';

import { contentCheckMode, withTimeout } from '@/lib/moderation/content-check-runtime';

import { reserveTextCheckUnits, textUnitsOf } from './text-check-budget';

/** The content filter categories the check can flag a text for. */
export const TEXT_CHECK_CATEGORIES = [
  'HATE',
  'INSULTS',
  'SEXUAL',
  'VIOLENCE',
  'MISCONDUCT',
] as const;

export type TextCheckCategory = (typeof TEXT_CHECK_CATEGORIES)[number];

/** A confidence that can flag a text; `NONE` never does. */
type FlaggingConfidence = Exclude<GuardrailContentFilterConfidence, 'NONE'>;

/**
 * For each category, the lowest confidence the service must report for the
 * text to be flagged; `null` means the category never flags.
 *
 * @design Chosen by evaluation, 2026-12-19
 * Evaluated on 60 sample texts in four languages, 40 that should pass
 * (chess talk, banter, self-deprecation) and 20 that should not
 * (`apps/web/scripts/text-check-eval.ts` with `samples.jsonl` beside it).
 * The evaluation speaks of filter strength: strength LOW reports confidence
 * HIGH only, strength MEDIUM confidence MEDIUM and above, so this table is
 * the combination that had no false positives there.
 * - VIOLENCE: not used. It flags chess idiom ("torture them in the
 *   endgame", "strangle the position") at confidence HIGH; even the weakest
 *   setting wrongly flagged 5 of the 40.
 * - MISCONDUCT: HIGH. At MEDIUM it wrongly flagged 5 (such as "kill the
 *   bishop pair"); at HIGH it flagged none, and still caught the offer to
 *   sell stolen accounts in all four languages.
 * - HATE: HIGH. At MEDIUM it flagged the Spanish "Las negras están
 *   estranguladas" (Black is being strangled); at HIGH it flagged none of
 *   the 40 and caught the hate texts in all four languages.
 * - INSULTS and SEXUAL: MEDIUM. No false positives at MEDIUM and above, and
 *   the violating texts in all four languages came back HIGH. Going down to
 *   LOW catches self-deprecation ("I am appalled at my own stupidity").
 *
 * With this table: 0 of 40 wrongly flagged, 1 of 20 missed (a Japanese
 * threat, which only VIOLENCE detects). The samples were written by the
 * people who chose the table; they are not a measured rate on real posts.
 */
export const TEXT_CHECK_FLAGS_FROM: Readonly<Record<TextCheckCategory, FlaggingConfidence | null>> =
  {
    HATE: 'HIGH',
    INSULTS: 'MEDIUM',
    SEXUAL: 'MEDIUM',
    MISCONDUCT: 'HIGH',
    VIOLENCE: null,
  };

/**
 * What {@link checkText} concluded.
 *
 * `flagged` lists the categories that reached their threshold in
 * {@link TEXT_CHECK_FLAGS_FROM}, in the order of
 * {@link TEXT_CHECK_CATEGORIES}.
 *
 * `unconfigured` means the check runs against the service (see
 * `contentCheckMode`) but one of `TEXT_CHECK_AWS_ROLE_ARN`,
 * `TEXT_CHECK_AWS_REGION`, `TEXT_CHECK_GUARDRAIL_ID` or
 * `TEXT_CHECK_GUARDRAIL_VERSION` is missing, which is always warned about in
 * Sentry. Nothing is judged then: every text stays unchecked, and an
 * unchecked text is not shown in the app. That is the safe default, so this
 * code can reach production before the AWS side is ready without letting any
 * unchecked text through. Local development and Preview never see
 * `unconfigured`: they use the stub.
 */
export type TextCheckResult =
  | { verdict: 'passed' }
  | { verdict: 'flagged'; categories: TextCheckCategory[] }
  | { verdict: 'unconfigured' };

/**
 * Thrown, before the service is called, when the day's budget cannot cover
 * this text. An expected state rather than a fault: the budget module raises
 * its own Sentry warning and puts a notification in the admin inbox (once a
 * day), so callers leave the text unchecked for a later day and do not
 * report it as an exception.
 */
export class TextCheckBudgetExhaustedError extends Error {
  constructor() {
    super('text check daily budget exhausted');
    this.name = 'TextCheckBudgetExhaustedError';
  }
}

/**
 * The environment variables {@link checkText} needs against the service;
 * without any of them it answers `unconfigured`. The admin status panel
 * (`/admin/content-checks`) lists their presence from here, so a variable
 * added to the check must be added here too.
 */
export const TEXT_CHECK_REQUIRED_ENV = [
  'TEXT_CHECK_AWS_ROLE_ARN',
  'TEXT_CHECK_AWS_REGION',
  'TEXT_CHECK_GUARDRAIL_ID',
  'TEXT_CHECK_GUARDRAIL_VERSION',
] as const;

/**
 * The whole call, retries and fetching credentials included, is abandoned
 * after this long and treated like an outage.
 */
const TEXT_CHECK_TIMEOUT_MS = 5_000;

/** The values `TEXT_CHECK_STUB` may take; anything else is an error. */
const TEXT_CHECK_STUB_VALUES = ['passed', 'flagged', 'unavailable'] as const;

/** Order of the service's confidences, weakest first. */
const CONFIDENCE_RANK: Record<GuardrailContentFilterConfidence, number> = {
  NONE: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
};

/**
 * Judges whether `text` may be shown to other members.
 *
 * In order:
 * 1. Against the service (`contentCheckMode`), a missing
 *    `TEXT_CHECK_AWS_ROLE_ARN`, `TEXT_CHECK_AWS_REGION`,
 *    `TEXT_CHECK_GUARDRAIL_ID` or `TEXT_CHECK_GUARDRAIL_VERSION` returns
 *    `unconfigured` and warns in Sentry (`text-check-unconfigured`), before
 *    any budget is reserved. `TEXT_CHECK_STUB` is not read in this mode, so
 *    it can never turn a misconfigured production deployment into one that
 *    passes everything.
 * 2. The text's units are reserved from the day's budget. The stub reserves
 *    exactly as the service does: it replaces the AWS call and nothing else,
 *    so the exhausted-budget path runs outside production too.
 * 3. The stub answers from `TEXT_CHECK_STUB`: unset, empty or `passed`
 *    passes, `flagged` is flagged for `INSULTS`, `unavailable` throws. Any
 *    other value throws too, so a typo does not silently pass every text.
 * 4. The guardrail is called, abandoned after 5 seconds.
 * 5. The highest confidence per category is compared with
 *    {@link TEXT_CHECK_FLAGS_FROM}.
 *
 * A reservation is not given back when the call then fails: the budget
 * errs on the side of counting too much.
 *
 * @throws {TextCheckBudgetExhaustedError} when the daily budget is spent
 *   (the service is not called).
 * @throws whatever the service call throws, the timeout, or the stub's
 *   `unavailable` and unknown values. Callers treat any throw as "could not
 *   be checked" and leave the text unchecked.
 */
export async function checkText(text: string): Promise<TextCheckResult> {
  let service: Guardrail | undefined;
  if (contentCheckMode() === 'service') {
    const roleArn = process.env.TEXT_CHECK_AWS_ROLE_ARN;
    const region = process.env.TEXT_CHECK_AWS_REGION;
    const guardrailId = process.env.TEXT_CHECK_GUARDRAIL_ID;
    const guardrailVersion = process.env.TEXT_CHECK_GUARDRAIL_VERSION;
    if (!roleArn || !region || !guardrailId || !guardrailVersion) {
      warnUnconfigured([
        !roleArn && 'TEXT_CHECK_AWS_ROLE_ARN',
        !region && 'TEXT_CHECK_AWS_REGION',
        !guardrailId && 'TEXT_CHECK_GUARDRAIL_ID',
        !guardrailVersion && 'TEXT_CHECK_GUARDRAIL_VERSION',
      ]);
      return { verdict: 'unconfigured' };
    }
    service = { roleArn, region, guardrailId, guardrailVersion };
  }

  if (!(await reserveTextCheckUnits(textUnitsOf(text)))) {
    throw new TextCheckBudgetExhaustedError();
  }

  if (!service) return stubVerdict();

  const client = bedrockClient(service.roleArn, service.region);
  const { guardrailId, guardrailVersion } = service;
  const response = await withTimeout(TEXT_CHECK_TIMEOUT_MS, 'text check', (abortSignal) =>
    client.send(
      new ApplyGuardrailCommand({
        guardrailIdentifier: guardrailId,
        guardrailVersion,
        source: 'INPUT',
        // FULL reports every filter's confidence, not only the ones that
        // intervened; with a detect-only guardrail nothing intervenes.
        outputScope: 'FULL',
        content: [{ text: { text } }],
      }),
      { abortSignal }
    )
  );
  return textCheckVerdict(response.assessments);
}

/**
 * The verdict for the service's `assessments`: each category's highest
 * confidence across all filters, compared with
 * {@link TEXT_CHECK_FLAGS_FROM}. No assessments, or no content policy in
 * them, means nothing was detected: `passed`. Only category names leave this
 * module; confidences and the text do not.
 */
export function textCheckVerdict(
  assessments: readonly GuardrailAssessment[] | undefined
): TextCheckResult {
  const highest = new Map<string, number>();
  for (const assessment of assessments ?? []) {
    for (const filter of assessment.contentPolicy?.filters ?? []) {
      if (!filter.type || !filter.confidence) continue;
      const rank = CONFIDENCE_RANK[filter.confidence] ?? 0;
      highest.set(filter.type, Math.max(highest.get(filter.type) ?? 0, rank));
    }
  }
  const categories = TEXT_CHECK_CATEGORIES.filter((category) => {
    const threshold = TEXT_CHECK_FLAGS_FROM[category];
    return threshold !== null && (highest.get(category) ?? 0) >= CONFIDENCE_RANK[threshold];
  });
  return categories.length > 0 ? { verdict: 'flagged', categories } : { verdict: 'passed' };
}

type Guardrail = {
  roleArn: string;
  region: string;
  guardrailId: string;
  guardrailVersion: string;
};

/**
 * The stub's verdict, chosen by `TEXT_CHECK_STUB` (see {@link checkText},
 * step 3). An empty value counts as unset, as an `.env` line
 * `TEXT_CHECK_STUB=` reads. No client or credentials are created.
 */
function stubVerdict(): TextCheckResult {
  const value = process.env.TEXT_CHECK_STUB || 'passed';
  switch (value) {
    case 'passed':
      return { verdict: 'passed' };
    case 'flagged':
      return { verdict: 'flagged', categories: ['INSULTS'] };
    case 'unavailable':
      throw new Error('text check stub is unavailable (TEXT_CHECK_STUB=unavailable)');
    default:
      throw new Error(
        `TEXT_CHECK_STUB is "${value}"; expected one of ${TEXT_CHECK_STUB_VALUES.join(', ')}`
      );
  }
}

/** The client {@link bedrockClient} last built, with what it was built for. */
let cachedClient: { roleArn: string; region: string; client: BedrockRuntimeClient } | undefined;

/**
 * The Bedrock runtime client for this role and region, built once and
 * reused while both stay the same, so the role's credentials are kept until
 * they expire instead of being fetched from STS on every check. Building it
 * lazily still works with Vercel's OIDC token, which arrives on each
 * request's header: the provider is only called when a request sends.
 * `audience` is not passed, so the token carries the team's default
 * audience, which is what the role's trust policy expects.
 */
function bedrockClient(roleArn: string, region: string): BedrockRuntimeClient {
  if (cachedClient?.roleArn === roleArn && cachedClient.region === region) {
    return cachedClient.client;
  }
  const client = new BedrockRuntimeClient({
    region,
    credentials: awsCredentialsProvider({ roleArn }),
  });
  cachedClient = { roleArn, region, client };
  return client;
}

/**
 * Raised whenever the check should use the service but cannot, which on a
 * production deployment needs fixing: every text then stays unchecked.
 * `missing` carries the variable names only, never values.
 */
function warnUnconfigured(missing: (string | false)[]): void {
  const names = missing.filter((name): name is string => Boolean(name));
  console.warn(`[text-check] texts stay unchecked; missing ${names.join(', ')}`);
  Sentry.captureMessage('text-check-unconfigured', {
    level: 'warning',
    extra: { missing: names },
  });
}
