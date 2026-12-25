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
 *
 * @design A long text is judged in pieces
 * The service limits how much text one call may carry, by region and tier,
 * so a member article (up to 50,000 characters) is not sent whole:
 * {@link checkLongText} splits it and judges the pieces in order. The limit
 * and the piece size are on {@link TEXT_CHECK_MAX_PIECE_CHARACTERS}.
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

/**
 * The same limit for one piece of a long text ({@link checkLongText}). Longer
 * than {@link TEXT_CHECK_TIMEOUT_MS} because a piece is up to 25 text units
 * where a post is one; how long the service takes over 25 units was not
 * measured (only production calls it), so this is a guess on the generous
 * side. A run's cost stays bounded either way: the article job takes five
 * rows a run and stops after three failures in a row.
 */
const TEXT_CHECK_PIECE_TIMEOUT_MS = 15_000;

/**
 * The longest text sent to the service in one call, in UTF-16 code units
 * (`String.length`, the measure `textUnitsOf` bills by): 25 text units.
 *
 * @design Why 25,000
 * AWS caps the input of one content filter call per account, region and
 * tier, as the quota "(Guardrails) Content policy maximum input size in text
 * units". Read on 2026-12-25 from the Amazon Bedrock endpoints and quotas
 * page (https://docs.aws.amazon.com/general/latest/gr/bedrock.html), the
 * defaults for the Standard tier, which this guardrail uses, were 1,000
 * units in us-east-1, us-east-2, us-west-2, ap-northeast-2, ap-southeast-1
 * and eu-west-1; 500 in ap-northeast-1, ap-south-1 and eu-central-1; 400 in
 * ap-southeast-2; 25 in eu-south-1 and eu-west-3; and 106 in every other
 * supported region. 25 units is therefore within the default of every
 * region, so `TEXT_CHECK_AWS_REGION` can change without this constant
 * following it, and a 50,000-character article is three calls at most
 * instead of one. The same page gives the Standard tier 200 text units a
 * second in us-east-1 and 25 a second in the smallest regions; pieces are
 * sent one after another, never in parallel, so one piece is also within
 * that.
 *
 * Not confirmed from that page: that a text unit is 1,000 characters (the
 * page uses the term without defining it; the figure is from the pricing
 * page and is what `textUnitsOf` already assumes), and what the service
 * answers to an input over the quota (assumed to be an error, which is why
 * nothing here relies on it).
 */
export const TEXT_CHECK_MAX_PIECE_CHARACTERS = 25_000;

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
  const target = checkTarget();
  if (target === 'unconfigured') return { verdict: 'unconfigured' };

  if (!(await reserveTextCheckUnits(textUnitsOf(text)))) {
    throw new TextCheckBudgetExhaustedError();
  }

  return judge(text, target, TEXT_CHECK_TIMEOUT_MS);
}

/**
 * {@link checkText} for a text that may be longer than one call to the
 * service can carry ({@link TEXT_CHECK_MAX_PIECE_CHARACTERS}). A text within
 * that length is judged by `checkText` itself. A longer one is split
 * ({@link splitTextForCheck}) and its pieces are judged in order, one call
 * each:
 *
 * - `flagged` as soon as one piece is flagged, with that piece's categories;
 *   the pieces after it are not sent. One flagged piece already decides that
 *   the text needs a moderator, who reads the whole text, so judging the
 *   rest would spend calls on a verdict that cannot change.
 * - `passed` only when every piece passed.
 *
 * @design The whole text's units are reserved before the first call
 * The units of all pieces are reserved from the daily budget in one
 * reservation. A text that does not fit in what is left of the day is
 * refused whole, before any call, instead of being judged up to the piece
 * at which the budget ran out: half a verdict cannot be recorded, so the
 * calls made for it would be paid for and thrown away, on every retry.
 * As everywhere, a reservation is never given back: not for the pieces left
 * unsent after a flagged one, and not when a call fails.
 *
 * A classifier sees each piece without the text around it, so a passage cut
 * in two is judged as two halves. The cuts are made between paragraphs
 * where possible to keep that rare.
 *
 * @throws {TextCheckBudgetExhaustedError} when the daily budget cannot cover
 *   the whole text (the service is not called).
 * @throws whatever a piece's call throws; no verdict is returned then, and
 *   the caller leaves the text unchecked, as for `checkText`.
 */
export async function checkLongText(text: string): Promise<TextCheckResult> {
  if (text.length <= TEXT_CHECK_MAX_PIECE_CHARACTERS) return checkText(text);

  const target = checkTarget();
  if (target === 'unconfigured') return { verdict: 'unconfigured' };

  const pieces = splitTextForCheck(text);
  const units = pieces.reduce((sum, piece) => sum + textUnitsOf(piece), 0);
  if (!(await reserveTextCheckUnits(units))) {
    throw new TextCheckBudgetExhaustedError();
  }

  for (const piece of pieces) {
    const result = await judge(piece, target, TEXT_CHECK_PIECE_TIMEOUT_MS);
    if (result.verdict === 'flagged') return result;
  }
  return { verdict: 'passed' };
}

/**
 * Splits `text` into pieces of at most `maxLength` UTF-16 code units that,
 * joined, are exactly `text`: nothing is dropped or added, so every character
 * is judged once.
 *
 * Each cut is made at the last paragraph break (an empty line) in the second
 * half of what would otherwise be a full piece, else at the last line break
 * there, else at `maxLength` itself, never between the two halves of a
 * surrogate pair. Only the second half is searched so that a break near the
 * start cannot produce a tiny piece: every piece but the last is longer than
 * half of `maxLength`, which bounds the number of calls, and with it the
 * units lost to rounding each piece up, at twice the minimum.
 */
export function splitTextForCheck(
  text: string,
  maxLength: number = TEXT_CHECK_MAX_PIECE_CHARACTERS
): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > maxLength) {
    const cut = cutPosition(rest, maxLength);
    pieces.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.length > 0 || pieces.length === 0) pieces.push(rest);
  return pieces;
}

/** Where the first piece of `text`, which is longer than `maxLength`, ends. */
function cutPosition(text: string, maxLength: number): number {
  const earliest = Math.floor(maxLength / 2);
  // A break may end exactly at `maxLength`, so the search starts where a
  // break of that length would begin.
  const paragraph = text.lastIndexOf('\n\n', maxLength - 2);
  if (paragraph >= earliest) return paragraph + 2;
  const line = text.lastIndexOf('\n', maxLength - 1);
  if (line >= earliest) return line + 1;
  const lastUnit = text.charCodeAt(maxLength - 1);
  const splitsSurrogatePair = lastUnit >= 0xd800 && lastUnit <= 0xdbff;
  return splitsSurrogatePair ? maxLength - 1 : maxLength;
}

/**
 * What a check runs against: the service with its settings, the stub
 * (outside production), or nothing because a setting is missing, which is
 * warned about here. Decided before any budget is reserved.
 */
function checkTarget(): Guardrail | 'stub' | 'unconfigured' {
  if (contentCheckMode() !== 'service') return 'stub';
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
    return 'unconfigured';
  }
  return { roleArn, region, guardrailId, guardrailVersion };
}

/**
 * One call for one text whose units are already reserved: the stub's answer,
 * or the guardrail's, abandoned after `timeoutMs`.
 */
async function judge(
  text: string,
  target: Guardrail | 'stub',
  timeoutMs: number
): Promise<RecordedVerdict> {
  if (target === 'stub') return stubVerdict();

  const client = bedrockClient(target.roleArn, target.region);
  const { guardrailId, guardrailVersion } = target;
  const response = await withTimeout(timeoutMs, 'text check', (abortSignal) =>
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
): RecordedVerdict {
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

/** A verdict about a text that was judged: every result but `unconfigured`. */
type RecordedVerdict = Exclude<TextCheckResult, { verdict: 'unconfigured' }>;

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
function stubVerdict(): RecordedVerdict {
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
