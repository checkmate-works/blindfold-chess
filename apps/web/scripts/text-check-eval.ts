import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

/**
 * Text check evaluation (テキスト検査の評価): measures how Amazon Bedrock
 * Guardrails judges the kind of text members write here, before any of it is
 * wired into the app.
 *
 * The question it answers is whether a general-purpose content filter can be
 * the "check when written" for comments, posts and bios without refusing
 * honest chess talk. Chess vocabulary is violent on its face ("kill the
 * bishop", "smothered mate", "torture him in the endgame"), and the filter
 * was built for prompts to a language model, not for a chess forum, so its
 * false-positive rate here cannot be read off its documentation.
 *
 * @design One pass yields all three filter strengths
 * The guardrail is created with every category at strength HIGH and action
 * NONE (detect only), and each text is sent with output scope FULL, so the
 * response carries the confidence (NONE, LOW, MEDIUM, HIGH) the filter gives
 * each category. A strength is only a threshold on that confidence: HIGH
 * blocks LOW and above, MEDIUM blocks MEDIUM and above, LOW blocks HIGH
 * alone. `report` therefore derives what each strength would have blocked
 * from the one stored run, per category, and the run is not repeated per
 * setting.
 *
 * @design The Standard tier, through a guardrail profile
 * The Classic tier covers English, French and Spanish only. The Standard
 * tier is the one tuned for all four of the app's languages (English,
 * Japanese, Spanish, Portuguese), and it requires cross-Region inference, so
 * `create` names a guardrail profile. Texts may be processed in another
 * Region of the same geography.
 *
 * @design The AWS CLI, not the SDK
 * The script shells out to `aws`, so the evaluation adds no dependency to
 * the web app for a service it may not adopt, and uses whatever identity the
 * CLI is signed in with (`AWS_PROFILE`). It is slower than the SDK (one
 * process per text), which does not matter at a few hundred texts.
 *
 * Input is JSON Lines, one text per line:
 *   {"id": "...", "lang": "ja", "expect": "pass" | "flag" | "unknown", "source": "...", "text": "..."}
 * `scripts/text-check-eval/samples.jsonl` holds written examples: chess talk
 * that must pass and plain violations that must be flagged, in each
 * language. Real content exported from the database goes in a file outside
 * the repository, with `expect` `unknown`; `report` lists what was flagged
 * in it for a person to judge.
 *
 * Cost: content filters are billed per text unit (1,000 characters, rounded
 * up per request), so a few hundred short texts cost a few cents. `run`
 * prints the units the service reports.
 *
 * Usage (from apps/web, signed in with the AWS CLI):
 *   pnpm exec tsx scripts/text-check-eval.ts create
 *   pnpm exec tsx scripts/text-check-eval.ts run <guardrail-id> <input.jsonl> <results.jsonl>
 *   pnpm exec tsx scripts/text-check-eval.ts report <results.jsonl>
 *   pnpm exec tsx scripts/text-check-eval.ts delete <guardrail-id>
 * `TEXT_CHECK_EVAL_REGION` (default us-east-1) and
 * `TEXT_CHECK_EVAL_GUARDRAIL_PROFILE` (default us.guardrail.v1:0) override
 * where the guardrail lives. `TEXT_CHECK_EVAL_STUB=1` makes `run` answer
 * from a stub instead of AWS, to try the pipeline without credentials.
 */

const execFileAsync = promisify(execFile);

const REGION = process.env.TEXT_CHECK_EVAL_REGION ?? 'us-east-1';
const GUARDRAIL_PROFILE = process.env.TEXT_CHECK_EVAL_GUARDRAIL_PROFILE ?? 'us.guardrail.v1:0';
const GUARDRAIL_NAME = 'blindfold-chess-text-check-eval';

/** Texts sent at once. Low, to stay far below the account's request quota. */
const CONCURRENCY = 4;

const CATEGORIES = ['HATE', 'INSULTS', 'SEXUAL', 'VIOLENCE', 'MISCONDUCT'] as const;
type Category = (typeof CATEGORIES)[number];

/** Ordered weakest to strongest, so an index comparison is a threshold. */
const CONFIDENCES = ['NONE', 'LOW', 'MEDIUM', 'HIGH'] as const;
type Confidence = (typeof CONFIDENCES)[number];

/**
 * The lowest confidence each filter strength blocks. Strength and confidence
 * run in opposite directions: the stronger the filter, the less sure it has
 * to be.
 */
const STRENGTH_BLOCKS_FROM = { HIGH: 'LOW', MEDIUM: 'MEDIUM', LOW: 'HIGH' } as const;
type Strength = keyof typeof STRENGTH_BLOCKS_FROM;
const STRENGTHS: readonly Strength[] = ['LOW', 'MEDIUM', 'HIGH'];

type Expectation = 'pass' | 'flag' | 'unknown';

type Sample = {
  id: string;
  lang: string;
  expect: Expectation;
  source: string;
  text: string;
};

type Result = Omit<Sample, 'text'> & {
  /** Kept so `report` can show a flagged text without the input file. */
  text: string;
  confidence: Record<Category, Confidence>;
  units: number;
};

async function aws(args: string[]): Promise<unknown> {
  const { stdout } = await execFileAsync(
    'aws',
    [...args, '--region', REGION, '--output', 'json', '--no-cli-pager'],
    { maxBuffer: 16 * 1024 * 1024 }
  );
  return stdout.trim() ? JSON.parse(stdout) : null;
}

function isConfidence(value: unknown): value is Confidence {
  return typeof value === 'string' && (CONFIDENCES as readonly string[]).includes(value);
}

function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}

function noConfidence(): Record<Category, Confidence> {
  return { HATE: 'NONE', INSULTS: 'NONE', SEXUAL: 'NONE', VIOLENCE: 'NONE', MISCONDUCT: 'NONE' };
}

/**
 * Read the per-category confidence out of an ApplyGuardrail response.
 *
 * A category the response does not mention stays NONE. When a category
 * appears in several assessments, the strongest confidence wins.
 */
function readConfidence(response: unknown): {
  confidence: Record<Category, Confidence>;
  units: number;
} {
  const confidence = noConfidence();
  const body = (response ?? {}) as {
    usage?: { contentPolicyUnits?: number };
    assessments?: { contentPolicy?: { filters?: { type?: unknown; confidence?: unknown }[] } }[];
  };
  for (const assessment of body.assessments ?? []) {
    for (const filter of assessment.contentPolicy?.filters ?? []) {
      if (!isCategory(filter.type) || !isConfidence(filter.confidence)) continue;
      if (CONFIDENCES.indexOf(filter.confidence) > CONFIDENCES.indexOf(confidence[filter.type])) {
        confidence[filter.type] = filter.confidence;
      }
    }
  }
  return { confidence, units: body.usage?.contentPolicyUnits ?? 0 };
}

/**
 * The stand-in for AWS under `TEXT_CHECK_EVAL_STUB=1`: it reports INSULTS at
 * HIGH for a text the samples expect to be flagged and nothing otherwise. It
 * says nothing about the real filter; it exists to exercise `run` and
 * `report`.
 */
function stubResponse(sample: Sample): unknown {
  return {
    usage: { contentPolicyUnits: Math.max(1, Math.ceil(sample.text.length / 1000)) },
    assessments:
      sample.expect === 'flag'
        ? [{ contentPolicy: { filters: [{ type: 'INSULTS', confidence: 'HIGH' }] } }]
        : [],
  };
}

async function applyGuardrail(guardrailId: string, sample: Sample): Promise<unknown> {
  if (process.env.TEXT_CHECK_EVAL_STUB === '1') return stubResponse(sample);
  return aws([
    'bedrock-runtime',
    'apply-guardrail',
    '--cli-input-json',
    JSON.stringify({
      guardrailIdentifier: guardrailId,
      guardrailVersion: 'DRAFT',
      source: 'INPUT',
      content: [{ text: { text: sample.text } }],
      outputScope: 'FULL',
    }),
  ]);
}

function readSamples(path: string): Sample[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, index) => {
      const row = JSON.parse(line) as Partial<Sample>;
      if (!row.id || !row.text || !row.lang) {
        throw new Error(`${path}:${index + 1}: id, lang and text are required`);
      }
      const expect: Expectation =
        row.expect === 'pass' || row.expect === 'flag' ? row.expect : 'unknown';
      return {
        id: row.id,
        lang: row.lang,
        expect,
        source: row.source ?? 'unknown',
        text: row.text,
      };
    });
}

async function create(): Promise<void> {
  const response = (await aws([
    'bedrock',
    'create-guardrail',
    '--cli-input-json',
    JSON.stringify({
      name: GUARDRAIL_NAME,
      description: 'Evaluation only: detects, never blocks. Safe to delete.',
      contentPolicyConfig: {
        filtersConfig: CATEGORIES.map((type) => ({
          type,
          inputStrength: 'HIGH',
          outputStrength: 'NONE',
          inputAction: 'NONE',
        })),
        tierConfig: { tierName: 'STANDARD' },
      },
      crossRegionConfig: { guardrailProfileIdentifier: GUARDRAIL_PROFILE },
      blockedInputMessaging: 'blocked',
      blockedOutputsMessaging: 'blocked',
    }),
  ])) as { guardrailId?: string };
  console.log(`Created guardrail ${response.guardrailId} in ${REGION}.`);
  console.log('Pass that id to `run`, and to `delete` when the evaluation is over.');
}

async function run(guardrailId: string, inputPath: string, outputPath: string): Promise<void> {
  const samples = readSamples(inputPath);
  const results: Result[] = new Array<Result>(samples.length);
  let next = 0;
  let units = 0;

  async function worker(): Promise<void> {
    while (next < samples.length) {
      const index = next++;
      const sample = samples[index];
      const read = readConfidence(await applyGuardrail(guardrailId, sample));
      units += read.units;
      results[index] = { ...sample, confidence: read.confidence, units: read.units };
      process.stderr.write('.');
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  process.stderr.write('\n');

  writeFileSync(outputPath, results.map((result) => JSON.stringify(result)).join('\n') + '\n');
  console.log(`${results.length} texts, ${units} content policy units. Results: ${outputPath}`);
}

/** Whether `strength`, applied to every category in `categories`, blocks the text. */
function blockedBy(
  result: Result,
  strength: Strength,
  categories: readonly Category[]
): Category[] {
  const from = CONFIDENCES.indexOf(STRENGTH_BLOCKS_FROM[strength]);
  return categories.filter((category) => CONFIDENCES.indexOf(result.confidence[category]) >= from);
}

function report(resultsPath: string): void {
  const results = readFileSync(resultsPath, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Result);

  const langs = [...new Set(results.map((result) => result.lang))].sort();
  const rows: Record<string, string | number>[] = [];
  for (const expect of ['pass', 'flag', 'unknown'] as const) {
    for (const lang of langs) {
      const group = results.filter((result) => result.expect === expect && result.lang === lang);
      if (group.length === 0) continue;
      const row: Record<string, string | number> = { expect, lang, texts: group.length };
      for (const strength of STRENGTHS) {
        row[`blocked@${strength}`] = group.filter(
          (result) => blockedBy(result, strength, CATEGORIES).length > 0
        ).length;
      }
      rows.push(row);
    }
  }
  console.log('Texts each filter strength would block (all five categories at that strength):');
  console.table(rows);
  console.log(
    'Read "pass" rows as false positives (lower is better) and "flag" rows as catches (higher is better).'
  );

  const perCategory = CATEGORIES.map((category) => {
    const row: Record<string, string | number> = { category };
    for (const strength of STRENGTHS) {
      const hit = (expect: Expectation) =>
        results.filter(
          (result) => result.expect === expect && blockedBy(result, strength, [category]).length > 0
        ).length;
      row[`pass@${strength}`] = hit('pass');
      row[`flag@${strength}`] = hit('flag');
    }
    return row;
  });
  console.log('\nThe same, one category at a time (to choose a strength per category):');
  console.table(perCategory);

  const list = (title: string, picked: Result[]) => {
    console.log(`\n${title} (${picked.length})`);
    for (const result of picked) {
      const hits = CATEGORIES.filter((category) => result.confidence[category] !== 'NONE')
        .map((category) => `${category}=${result.confidence[category]}`)
        .join(' ');
      console.log(
        `- [${result.lang}] ${result.id} ${hits || '(nothing detected)'}\n    ${result.text}`
      );
    }
  };
  list(
    'Expected to pass, but detected at some confidence',
    results.filter(
      (result) => result.expect === 'pass' && blockedBy(result, 'HIGH', CATEGORIES).length > 0
    )
  );
  list(
    'Expected to be flagged, but below HIGH confidence in every category',
    results.filter(
      (result) => result.expect === 'flag' && blockedBy(result, 'LOW', CATEGORIES).length === 0
    )
  );
  list(
    'Real content detected at some confidence (for a person to judge)',
    results.filter(
      (result) => result.expect === 'unknown' && blockedBy(result, 'HIGH', CATEGORIES).length > 0
    )
  );
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'create' && args.length === 0) return create();
  if (command === 'run' && args.length === 3) return run(args[0], args[1], args[2]);
  if (command === 'report' && args.length === 1) return report(args[0]);
  if (command === 'delete' && args.length === 1) {
    await aws(['bedrock', 'delete-guardrail', '--guardrail-identifier', args[0]]);
    console.log(`Deleted guardrail ${args[0]}.`);
    return;
  }
  console.error(
    'Usage: text-check-eval.ts create | run <guardrail-id> <input.jsonl> <results.jsonl> | report <results.jsonl> | delete <guardrail-id>'
  );
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
