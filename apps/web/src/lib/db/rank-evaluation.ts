/**
 * Rank Achievement Evaluation
 *
 * @description
 * Evaluates whether a user qualifies for belt rank promotions after completing
 * challenges, passing exam problems or publishing games. Uses an evaluator
 * pattern: one function per requirement `type`
 * (e.g., `challenge_score`). Every unachieved rank is evaluated independently —
 * an unmet lower rank never blocks a higher one (skip-grants are allowed by
 * design). Grants are idempotent via `onConflictDoNothing`.
 *
 * @design Evaluator pattern, not per-rank strategy
 *
 * Evaluators are keyed by `requirement.type`, not by rank slug. This means:
 * - Adding a new rank: seed data only, no code changes.
 * - Adding a new requirement type: add one evaluator to
 *   the `evaluators` record here, and a type guard branch in
 *   `parseRequirements` (`./data/ranks.ts` — the type guards live there, not
 *   in this module).
 *
 * @design Called outside the challenge transaction
 *
 * `checkAndGrantRanks` must run AFTER `writeChallengeResult`'s transaction
 * commits, so that `challenge_best_scores` reflects the latest data. It is
 * wrapped in try-catch at the call site — rank evaluation failure must never
 * break the challenge result save flow.
 *
 * @design Per-pass evaluation context
 *
 * `checkAndGrantRanks` evaluates every unachieved rank in ONE pass, so its
 * evaluators share a `RankEvalContext` for that pass rather than each
 * querying independently. This matters most for `game_publish_win` and
 * `game_publish_win_hidden_board`: their WHERE clauses are identical
 * (author's public, non-deleted, won games — `game_publish_win_hidden_board`
 * just reads more columns off the same rows), so a new player evaluated for
 * both 1kyu and 1dan in the same pass would otherwise run that query twice.
 * `RankEvalContext.getWonPublicGames()` fetches it once (lazily, only if a
 * game-based evaluator actually runs) and both evaluators filter the shared
 * result in TS. `getCompletedStepKeys()` does the same for `exam_problem`:
 * 2kyu's two problems read one fetch of the user's `dojo_step_completions`.
 *
 * @design Exams grant through the ordinary pass, one problem at a time
 *
 * An exam problem is solved and recorded on its own: `submitExamProblem`
 * (`lib/dojo/exam.ts`) grades the answer and, on a pass, writes
 * `exam:<rank>:<problem>` to `dojo_step_completions`. It never inserts into
 * `user_ranks` itself. The caller then runs this evaluation, and the
 * `exam_problem` evaluator sees the row; once every problem of the exam is
 * recorded, the rank is granted like any other. Keeping one grant path means
 * the web's promotion modal and the app's `grantedRanks` work unchanged, and
 * recording problems singly means no progress state has to span screens.
 *
 * @design Where the belt system (段級位) lives
 *
 * - Tables: `ranks` (admin-managed master data), `user_ranks` (INSERT-only
 *   achievement history, service role only) and `dojo_step_completions`
 *   (completed guide pages and passed exam problems, read by `exam_problem`)
 *   in `./schema/ranks.ts`; client roles cannot reach them
 *   (`drizzle/supabase/foreign_keys_and_grants.sql`).
 * - Exam problems: the problems and the grader are shared constants in
 *   `@blindfold-chess/features/dojo-journey`; `lib/dojo/exam.ts` grades and
 *   records a pass, `lib/dojo/step-completions.ts` reads and writes the
 *   completed-steps set.
 * - Definitions: `./data/ranks.ts` — `ranksSeedData` (requirements are JSONB
 *   arrays, implicit AND; `[]` means "conditions not yet defined"),
 *   `ALL_RANK_SLUGS`, `RANK_COLORS`, the `RankRequirement` union and
 *   `parseRequirements` with its type guards.
 * - Evaluation: this module. `checkAndGrantRanks` runs every evaluator;
 *   `evaluateRanksAfterCreate` wraps it for the triggers.
 * - Triggers: every rank-relevant write calls
 *   `evaluateRanksAndRefreshEntitlements` (`./rank-grant-flow.ts`, which also
 *   refreshes the dan-tier ad-free cookie): `save-challenge-result.ts`,
 *   `games/shared/_actions/publish-game.ts`,
 *   `games/shared/[id]/_actions/claim-shared-game.ts`, the web's exam
 *   Server Action and the web's AI-game result action (`saveGameResult`,
 *   when the win recorded a `game:` step key); the mobile exam route
 *   (`api/mobile/v1/dojo/exams/...`) and the mobile game result route
 *   (`api/mobile/v1/games/results`) call `evaluateRanksAfterCreate` directly. `lib/positions/user-position-mutations.ts`
 *   still evaluates after a post although no requirement counts posts any
 *   more — the evaluation is idempotent and harmless, and removing it would
 *   mean reworking how the post screens pass `grantedRanks` along.
 * - Surfacing: `practice/_components/RankAchievementModal.tsx` reads the
 *   granted ranks that `useChallengeResultSave` stashed in sessionStorage;
 *   `/dojo/ranks` (`dojo/ranks/page.tsx`, ISR) lists every rank in the states
 *   `achieved` / `next` / `unachieved` / `coming-soon` from
 *   `dojo/ranks/_lib/requirement-items.ts`, which also renders requirement
 *   labels; `/dojo` recommends the next rank via `resolveNextRank` /
 *   `resolveRecommendedNextSlug` in `../dojo/rank-progression.ts` (the API routes and
 *   `../dojo/exam.ts` read the same module, and the cached `ranks` reads in
 *   `../dojo/rank-queries.ts`).
 * - No `profiles.currentRankId` cache: a user's rank is derived from
 *   `user_ranks` (≤15 rows per user); `resolveHighestRankSlug` in
 *   `./data/ranks.ts` is the one place that picks "the" rank of a user.
 * - "Claim" means something else in this codebase: `play.claim.*` /
 *   `claim-shared-game` attach an anonymous game to an account. A player
 *   earns 1kyu/1dan by *winning* a qualifying game while signed in (the
 *   result report records it, `save-game-result.ts`) or by *publishing* one,
 *   never by claiming a promotion.
 *
 * To add a rank: an entry in `ranksSeedData`, its slug in `ALL_RANK_SLUGS`
 * and colour in `RANK_COLORS`, `ranks.rankNames.<slug>` and
 * `rankAchievement.rankNames.<slug>` in every `messages/*.json`, then
 * `pnpm db:seed`. To add a requirement type: a member of the
 * `RankRequirement` union and a type-guard branch in `parseRequirements`
 * (both in `./data/ranks.ts`), an evaluator in {@link evaluators} here, a
 * label branch in `buildRequirementItems` (`dojo/ranks/_lib/requirement-items.ts`),
 * and the seed entry that uses it — the guard and the seed ship together,
 * because an unknown type is dropped, not failed.
 *
 * @see {@link checkAndGrantRanks} — entry point
 * @see {@link evaluators} — registry of requirement type evaluators
 */
import { examStepKey, gameWinStepKey } from '@blindfold-chess/features/dojo-journey';
import { and, asc, eq } from 'drizzle-orm';
import 'server-only';

import { qualifiesAsHiddenBoardWin } from '@/lib/games/hidden-board-win';
import { isConstrainedPlaySettings } from '@/lib/games/play-settings-constraint';
import type {
  GamePlaySettings,
  MoveOperationLog,
  OperationTotals,
  PlaySettingsChangeEntry,
} from '@/lib/games/saved-game-types';
import { captureError } from '@/lib/sentry/capture-error';

import type {
  ChallengeScoreRequirement,
  ExamProblemRequirement,
  GamePublishWinHiddenBoardRequirement,
  GamePublishWinRequirement,
  GrantedRank,
  RankRequirement,
} from './data/ranks';
import { parseRequirements } from './data/ranks';
import { publiclyVisible } from './games-visibility';
import { db } from './index';
import { challengeBestScores, dojoStepCompletions, games, ranks, userRanks } from './schema';

// ---------------------------------------------------------------------------
// Pre-fetched scores cache type
// ---------------------------------------------------------------------------

type BestScoreCache = Map<string, number>;

/** Exported for tests building a `RankEvalContext` directly. */
export function bestScoreCacheKey(menuType: string, leaderboardKey: string): string {
  return `${menuType}:${leaderboardKey}`;
}

// ---------------------------------------------------------------------------
// Per-pass evaluation context
// ---------------------------------------------------------------------------

type WonPublicGameRow = {
  playSettings: GamePlaySettings | null;
  playSettingsLog: PlaySettingsChangeEntry[] | null;
  operationLogs: MoveOperationLog[] | null;
  operationTotals: OperationTotals | null;
  // Together these reconstruct the position the game actually started from —
  // read by the 1dan evaluator, which requires a standard start (see
  // `startedFromStandardPosition`). `game_publish_win` (1kyu) ignores them.
  startingFen: string | null;
  setupPlies: number | null;
};

type RankEvalContext = {
  userId: string;
  getBestScore(menuType: string, leaderboardKey: string): number | undefined;
  /** Lazy + memoized: both game evaluators filter this single fetch in TS. */
  getWonPublicGames(): Promise<WonPublicGameRow[]>;
  /**
   * The user's `dojo_step_completions` keys. Lazy + memoized: 2kyu has two
   * `exam_problem` requirements, and both read this one fetch.
   */
  getCompletedStepKeys(): Promise<ReadonlySet<string>>;
};

/**
 * Build the per-pass context `checkAndGrantRanks` shares across every rank
 * it evaluates. Exported so tests can exercise `evaluateRankRequirements`
 * directly without duplicating this wiring.
 */
export function createRankEvalContext(userId: string, scoreCache: BestScoreCache): RankEvalContext {
  let wonPublicGames: Promise<WonPublicGameRow[]> | null = null;
  let completedStepKeys: Promise<ReadonlySet<string>> | null = null;

  return {
    userId,
    getBestScore: (menuType, leaderboardKey) =>
      scoreCache.get(bestScoreCacheKey(menuType, leaderboardKey)),
    getWonPublicGames: () => {
      wonPublicGames ??= db
        .select({
          playSettings: games.playSettings,
          playSettingsLog: games.playSettingsLog,
          operationLogs: games.operationLogs,
          operationTotals: games.operationTotals,
          startingFen: games.startingFen,
          setupPlies: games.setupPlies,
        })
        .from(games)
        .where(and(eq(games.authorId, userId), eq(games.result, 'win'), publiclyVisible()));
      return wonPublicGames;
    },
    getCompletedStepKeys: () => {
      completedStepKeys ??= Promise.resolve(
        db
          .select({ stepKey: dojoStepCompletions.stepKey })
          .from(dojoStepCompletions)
          .where(eq(dojoStepCompletions.userId, userId))
      ).then((rows) => new Set(rows.map((row) => row.stepKey)));
      return completedStepKeys;
    },
  };
}

// ---------------------------------------------------------------------------
// Evaluators — one per requirement type
// ---------------------------------------------------------------------------

type RequirementEvaluator<T extends RankRequirement = RankRequirement> = (
  ctx: RankEvalContext,
  requirement: T
) => Promise<boolean>;

/**
 * Mapped over `RankRequirement['type']` so adding a new requirement type to
 * the union without adding an evaluator here is a compile error, not a
 * silent runtime miss.
 */
type EvaluatorRegistry = {
  [K in RankRequirement['type']]: RequirementEvaluator<Extract<RankRequirement, { type: K }>>;
};

const evaluators: EvaluatorRegistry = {
  challenge_score: async (ctx, requirement: ChallengeScoreRequirement) => {
    const score = ctx.getBestScore(requirement.menuType, requirement.leaderboardKey);
    return score !== undefined && score >= requirement.minScore;
  },
  // A pass is recorded one problem at a time (`submitExamProblem` in
  // `lib/dojo/exam.ts` writes `exam:<rank>:<problem>` after grading it), so
  // this only asks whether that row exists. Once every problem of an exam is
  // recorded, the ordinary pass grants the rank — there is no separate grant
  // path for exams.
  exam_problem: async (ctx, requirement: ExamProblemRequirement) => {
    const completed = await ctx.getCompletedStepKeys();
    return completed.has(examStepKey(requirement.exam, requirement.problem));
  },
  // The "was it constrained?" test reads a JSONB blob and is product logic
  // worth keeping honest and unit-tested, so it stays in TS rather than
  // becoming an un-indexable SQL predicate over `play_settings`. Only the
  // cheap, indexed half of the filter goes to the database (via
  // `getWonPublicGames`); the row set left over is one user's won games,
  // which is small.
  //
  // A win graded from a finished game's result report (`saveAiGameResult`)
  // is a `game:` step key and meets the requirement on its own: the game is
  // never published, so it has no row here. A published win still counts.
  game_publish_win: async (ctx, requirement: GamePublishWinRequirement) => {
    const completed = await ctx.getCompletedStepKeys();
    if (completed.has(gameWinStepKey(requirement))) return true;
    const rows = await ctx.getWonPublicGames();
    const qualifying = rows.filter((row) => isConstrainedPlaySettings(row.playSettings));
    return qualifying.length >= requirement.minCount;
  },
  game_publish_win_hidden_board: async (ctx, requirement: GamePublishWinHiddenBoardRequirement) => {
    const completed = await ctx.getCompletedStepKeys();
    if (completed.has(gameWinStepKey(requirement))) return true;
    const rows = await ctx.getWonPublicGames();
    // The per-row rule (standard start, board hidden throughout, peeks within
    // budget, fail-closed on legacy rows) lives in `qualifiesAsHiddenBoardWin`
    // so it can be exercised without a database — see its TSDoc.
    const qualifying = rows.filter((row) => qualifiesAsHiddenBoardWin(row, requirement.maxPeeks));
    return qualifying.length >= requirement.minCount;
  },
};

// ---------------------------------------------------------------------------
// Core evaluation logic
// ---------------------------------------------------------------------------

/**
 * Evaluate whether a user meets ALL requirements for a given rank.
 * Returns true only if every requirement is satisfied (implicit AND).
 */
export async function evaluateRankRequirements(
  ctx: RankEvalContext,
  requirements: RankRequirement[]
): Promise<boolean> {
  for (const req of requirements) {
    // Loose lookup (vs. the exhaustively-typed `evaluators` declaration)
    // because `req` here is a runtime union member, not a specific `K` — an
    // unrecognised `req.type` (e.g. stale seed data) must fail closed rather
    // than throw.
    const evaluate = (evaluators as Record<string, RequirementEvaluator>)[req.type];
    if (!evaluate) return false; // Unknown requirement type = fail
    const met = await evaluate(ctx, req);
    if (!met) return false;
  }
  return true;
}

/**
 * Check and grant any newly achievable ranks for a user.
 *
 * Called after every rank-relevant trigger (challenge save, exam problem
 * pass, game publish, game claim). Evaluates every unachieved rank
 * INDEPENDENTLY, in level order: each rank grants the moment its own
 * requirements are met, regardless of lower ranks — so a brand-new
 * player who publishes a black-belt-grade win jumps straight to 1dan
 * with no kyū ranks at all. Sparse achievement sets are a supported
 * state everywhere downstream (`resolveNextRank` recommends the first
 * unachieved slug above the highest achieved rank; the ranks grid and
 * admin stats key off actual rows).
 *
 * This is a deliberate product choice (UGC first): the old linear
 * "stop at the first unmet rank" gate was removed 2026-07-18 so a
 * single won game can promote anyone immediately.
 *
 * Note: This function uses its own transaction. It should be called
 * AFTER the challenge result transaction commits, so that
 * challenge_best_scores reflects the latest data.
 */
export async function checkAndGrantRanks(userId: string): Promise<GrantedRank[]> {
  const granted: GrantedRank[] = [];

  // 1. Get all rank IDs the user already has, all ranks, and pre-fetch all best scores in parallel
  const [achievedRanks, allRanks, allBestScores] = await Promise.all([
    db.select({ rankId: userRanks.rankId }).from(userRanks).where(eq(userRanks.userId, userId)),
    db.select().from(ranks).orderBy(asc(ranks.level)),
    db
      .select({
        menuType: challengeBestScores.menuType,
        leaderboardKey: challengeBestScores.leaderboardKey,
        score: challengeBestScores.score,
      })
      .from(challengeBestScores)
      .where(eq(challengeBestScores.userId, userId)),
  ]);

  const achievedRankIds = new Set(achievedRanks.map((r) => r.rankId));

  // Build in-memory score cache to avoid N+1 queries during evaluation
  const scoreCache: BestScoreCache = new Map(
    allBestScores.map((s) => [bestScoreCacheKey(s.menuType, s.leaderboardKey), s.score])
  );
  const ctx = createRankEvalContext(userId, scoreCache);

  // 2. Filter to unachieved ranks
  const unachievedRanks = allRanks.filter((r) => !achievedRankIds.has(r.id));

  // 3. For each unachieved rank (in level order), evaluate requirements
  for (const rank of unachievedRanks) {
    const requirements = parseRequirements(rank.requirements);
    if (requirements.length === 0) continue; // No requirements = skip

    const met = await evaluateRankRequirements(ctx, requirements);
    if (!met) continue; // Independent evaluation: an unmet rank never blocks higher ones

    // 4. Grant the rank
    await db
      .insert(userRanks)
      .values({
        userId,
        rankId: rank.id,
      })
      .onConflictDoNothing({
        target: [userRanks.userId, userRanks.rankId],
      });

    granted.push({ slug: rank.slug, level: rank.level, color: rank.color });

    // Note: rank achievements are NOT recorded in user_activity_log. The
    // `user_ranks` table is itself an immutable, INSERT-only achievement
    // history (with `achievedAt`), so logging here would only duplicate that
    // authoritative source. user_activity_log is reserved for events that
    // leave no other durable trace (auth) or are reversible (like/follow).
  }

  return granted;
}

/**
 * Best-effort rank evaluation for the tail of a write that may earn a rank
 * (every trigger listed in the module header reaches it, most through
 * `evaluateRanksAndRefreshEntitlements`). Rank
 * evaluation is supplementary and must not fail the write, so failures are
 * swallowed after being reported (console + Sentry). Call AFTER the write
 * commits so the fresh row is visible to the evaluators (e.g. the
 * `exam:<rank>:<problem>` step an `exam_problem` requirement looks for).
 */
export async function evaluateRanksAfterCreate(
  userId: string,
  context: string
): Promise<GrantedRank[]> {
  try {
    return await checkAndGrantRanks(userId);
  } catch (error) {
    captureError(error, `Failed to check/grant ranks after ${context}`);
    return [];
  }
}
