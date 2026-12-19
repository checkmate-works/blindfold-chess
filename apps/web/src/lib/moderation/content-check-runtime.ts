/**
 * What the automated content checks (the avatar image check and the post text
 * check) share about how they run: whether they call the real service or a
 * stub, and how a call is abandoned after a time limit.
 *
 * Both checks wrap an AWS service behind one function and answer with a stub
 * outside production, so the rule that decides "is this production?" lives
 * here once. A second copy could drift and let one check call AWS from a
 * Preview deployment, or let the other pass everything on a stub's say-so in
 * production.
 */
import 'server-only';

/**
 * Whether checks go to the moderation service or to the stub.
 *
 * `stub` only on evidence that this is not production: a build whose
 * `NODE_ENV` is not `production` (local development, tests), or a Vercel
 * deployment whose `VERCEL_ENV` is `preview` or `development`. Everything
 * else is `service`, including a production build with `VERCEL_ENV` unset or
 * set to something unexpected (hosted elsewhere, or a renamed environment):
 * defaulting to the service means a production deployment never lets content
 * through on a stub's say-so; at worst it reports `unconfigured`. Treating
 * only `VERCEL_ENV === 'production'` as production was not done, because a
 * production deployment missing that variable would then fall to the stub.
 *
 * Known limit: the decision reads environment variables only, so a local
 * development server pointed at the production database writes the stub's
 * "passed" onto production rows.
 */
export function contentCheckMode(): 'service' | 'stub' {
  if (process.env.NODE_ENV !== 'production') return 'stub';
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === 'preview' || vercelEnv === 'development') return 'stub';
  return 'service';
}

/**
 * Runs `run`, rejecting after `ms` whether or not it honours the signal it is
 * given (the signal is aborted at the same moment). The timer is cleared once
 * either side settles, so a finished check leaves nothing scheduled.
 *
 * The limit is kept by racing against a timer rather than by the signal
 * alone because an AWS SDK call on a cold client first exchanges the Vercel
 * OIDC token with STS for the role's credentials, and the SDK's
 * `abortSignal` is not known to cut that exchange short.
 *
 * @param label - Names the check in the error, as
 *   `<label> timed out after <ms> ms`.
 */
export async function withTimeout<T>(
  ms: number,
  label: string,
  run: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timed out after ${ms} ms`);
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
