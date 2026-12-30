/**
 * The loop every periodic text check runs over its queue of unchecked rows:
 * judge each text with {@link checkText} (or the job's own `check`), record
 * the verdict against the text
 * that was judged, back a failing row off, and stop when the service looks
 * down, is not configured, or the day's budget is spent. The post job
 * (`check-unchecked-post-texts.ts`) and the bio job
 * (`@/lib/users/check-unchecked-bios.ts`) differ only in which rows they read
 * and how they write, which they pass in; the reasoning behind each rule here
 * is in the post job's module TSDoc, which was the first and is the model.
 */
import * as Sentry from '@sentry/nextjs';
import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import 'server-only';

import {
  TextCheckBudgetExhaustedError,
  type TextCheckResult,
  checkText,
} from '@/lib/content/text-check';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * Rows judged per run of one job. Not a cost limit (the check's daily budget
 * is): it keeps a run short even when every call waits for the service's
 * timeout. At one run every ten minutes this still clears 3,600 rows a day
 * per job.
 */
export const TEXT_CHECK_BATCH_SIZE = 25;

/**
 * Hours a row stays out of the queue after the check failed on it. Six
 * gives a text the service keeps rejecting four attempts a day instead of
 * 144, while a row that failed during a passing outage is judged the same
 * day.
 */
export const TEXT_CHECK_RETRY_AFTER_HOURS = 6;

/**
 * Whether a row may be judged now, by its "check failed at" column: it never
 * failed, or its last failure is more than
 * {@link TEXT_CHECK_RETRY_AFTER_HOURS} hours old.
 */
export function textCheckRetryDueSql(failedAt: AnyColumn): SQL {
  return sql`(${failedAt} IS NULL OR ${failedAt} < now() - make_interval(hours => ${TEXT_CHECK_RETRY_AFTER_HOURS}))`;
}

/** The rows {@link textCheckRetryDueSql} leaves out: those still backing off. */
export function textCheckBackingOffSql(failedAt: AnyColumn): SQL {
  return sql`${failedAt} >= now() - make_interval(hours => ${TEXT_CHECK_RETRY_AFTER_HOURS})`;
}

/**
 * Failures in a row that end a run. A row that fails on its own is followed
 * by rows that pass; several in a row point to the service being down, and
 * every further attempt would only spend reserved units on another failure.
 */
export const TEXT_CHECK_MAX_CONSECUTIVE_FAILURES = 3;

/**
 * A text check's failure as it may be reported: the kind of error, its
 * SQLSTATE and the row's id, and nothing of the database error itself.
 *
 * @design The writes compare a row against the text that was judged, so a
 * failed query's message (Drizzle quotes the query's parameters) holds a
 * member's post, bio, comment or game title. What members write is not sent
 * to an outside monitoring service, so the original error is neither kept as
 * the `cause` nor quoted.
 */
export class TextCheckFailure extends Error {
  readonly errorClass: string;
  readonly sqlState: string | undefined;
  readonly rowId: string | undefined;

  constructor(error: unknown, rowId?: string) {
    const errorClass = error instanceof Error ? error.name : typeof error;
    const sqlState =
      sqlStateOf(error) ?? sqlStateOf(error instanceof Error ? error.cause : undefined);
    super(
      `text check failed: ${errorClass}${sqlState ? ` (SQLSTATE ${sqlState})` : ''}` +
        (rowId ? ` on row ${rowId}` : '')
    );
    this.name = 'TextCheckFailure';
    this.errorClass = errorClass;
    this.sqlState = sqlState;
    this.rowId = rowId;
  }
}

const SQLSTATE = /^[0-9A-Z]{5}$/;

function sqlStateOf(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('code' in value)) return undefined;
  return typeof value.code === 'string' && SQLSTATE.test(value.code) ? value.code : undefined;
}

/** `error` as a {@link TextCheckFailure}, keeping the row's id one already carries. */
function asTextCheckFailure(error: unknown): TextCheckFailure {
  return error instanceof TextCheckFailure ? error : new TextCheckFailure(error);
}

/**
 * Runs a job for the row that was just written, from the write's
 * after-response work. Never throws: an error is reported under `errorLabel`,
 * as a {@link TextCheckFailure} so that no member's text leaves with it, and
 * a row left without a verdict is picked up by the next cron run.
 */
export async function checkNowReportingFailure(
  errorLabel: string,
  judge: (errorLabel: string) => Promise<unknown>
): Promise<void> {
  try {
    await judge(errorLabel);
  } catch (error) {
    captureError(asTextCheckFailure(error), `${errorLabel} text check failed`);
  }
}

async function writeOrFail<T>(row: TextCheckQueueRow, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    throw new TextCheckFailure(error, row.id);
  }
}

export type TextCheckQueueReport = {
  /** Rows taken from the queue and attempted this run. */
  checked: number;
  /** `passed` verdicts written. */
  passed: number;
  /** `flagged` verdicts written. */
  flagged: number;
  /**
   * Rows that could not be judged: they stay unchecked and out of the queue
   * for {@link TEXT_CHECK_RETRY_AFTER_HOURS} hours.
   */
  failed: number;
};

export type TextCheckQueueRow = { id: string; text: string };

/**
 * A check's result that is recorded on the row: every {@link TextCheckResult}
 * but `unconfigured`, which judged nothing. A flagged one carries the
 * categories, so that a job stores the reason in the UPDATE that stores the
 * verdict and the two can never describe different texts.
 */
export type RecordedTextVerdict = Exclude<TextCheckResult, { verdict: 'unconfigured' }>;

export type JudgeTextQueueOptions<Row extends TextCheckQueueRow> = {
  /** The queue's head, oldest first, at most {@link TEXT_CHECK_BATCH_SIZE}. */
  rows: readonly Row[];
  /**
   * Record `result` for `row`, only if its text is still `row.text`: the
   * verdict, and with it the categories of a flagged text or `null` for a
   * passed one, so that no earlier reason outlives its verdict. Resolves
   * `false` when the text changed while it was judged (nothing is written
   * then).
   */
  writeVerdict: (row: Row, result: RecordedTextVerdict) => Promise<boolean>;
  /** Take `row` out of the queue for a while, only if its text is still `row.text`. */
  writeFailure: (row: Row) => Promise<void>;
  /** Prefix of the error reported once a run when the service throws. */
  errorLabel: string;
  /**
   * The Sentry warnings a run raises, with counts only — never an id or a
   * text, which would put member data in Sentry.
   */
  warnings: { flagged: string; failed: string };
  /**
   * What judges one row's text; {@link checkText} when left out. The article
   * job passes `checkLongText`, whose texts can be longer than one call to
   * the service may carry. Whatever is passed must behave as `checkText`
   * does: reserve from the daily budget before calling the service, and
   * throw `TextCheckBudgetExhaustedError` when the budget cannot cover the
   * text.
   */
  check?: (text: string) => Promise<TextCheckResult>;
};

/**
 * Judges `rows` in order and records each verdict, returning what the run
 * did. Stops early, without counting the row as failed, when the check is
 * not configured or its daily budget is spent: neither is a fault of the
 * row, and a later run picks it up again. A write that throws ends the run
 * with a {@link TextCheckFailure}.
 */
export async function judgeTextQueue<Row extends TextCheckQueueRow>(
  options: JudgeTextQueueOptions<Row>
): Promise<TextCheckQueueReport> {
  const { rows, writeVerdict, writeFailure, errorLabel, warnings, check = checkText } = options;
  const report: TextCheckQueueReport = { checked: 0, passed: 0, flagged: 0, failed: 0 };
  if (rows.length === 0) return report;

  let serviceErrorReported = false;
  let consecutiveFailures = 0;

  for (const row of rows) {
    let result: TextCheckResult;
    try {
      result = await check(row.text);
    } catch (error) {
      // The spent budget was already raised as a Sentry warning by the
      // budget; every later row would be refused the same way until the
      // next UTC day.
      if (error instanceof TextCheckBudgetExhaustedError) break;
      // One report per run: an outage fails every row the same way. The
      // error is the service's and carries neither the text nor the member.
      if (!serviceErrorReported) {
        captureError(error, `${errorLabel} text check failed`);
        serviceErrorReported = true;
      }
      report.checked++;
      report.failed++;
      await writeOrFail(row, () => writeFailure(row));
      consecutiveFailures++;
      if (consecutiveFailures >= TEXT_CHECK_MAX_CONSECUTIVE_FAILURES) break;
      continue;
    }

    // Not configured: nothing can be judged this run, and no row is at fault.
    if (result.verdict === 'unconfigured') break;
    report.checked++;
    consecutiveFailures = 0;

    if (!(await writeOrFail(row, () => writeVerdict(row, result)))) continue;
    if (result.verdict === 'passed') report.passed++;
    else report.flagged++;
  }

  if (report.flagged > 0) {
    Sentry.captureMessage(warnings.flagged, {
      level: 'warning',
      extra: { flagged: report.flagged, checked: report.checked },
    });
  }
  if (report.failed > 0) {
    Sentry.captureMessage(warnings.failed, {
      level: 'warning',
      extra: { failed: report.failed, checked: report.checked },
    });
  }

  return report;
}
