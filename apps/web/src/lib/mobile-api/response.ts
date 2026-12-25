import { NextResponse } from 'next/server';

import { isPlainObject } from '@blindfold-chess/features/common';
import { TIME_ZONE_HEADER } from '@blindfold-chess/features/streak';
import 'server-only';

import { captureError } from '@/lib/sentry/capture-error';

/**
 * JSON for the mobile API. Never cached by an intermediary (every answer is
 * the signed-in user's own), and CORS-open so the Expo web preview can call
 * it; native apps send no preflight. The API authenticates with a bearer
 * token, never cookies, so allowing any origin exposes nothing a cookie
 * session would.
 */
const MOBILE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Access-Control-Allow-Origin': '*',
  // X-App-Platform: the app names its OS on every request (`appPlatformOf`).
  'Access-Control-Allow-Headers': `Authorization, Content-Type, X-App-Platform, ${TIME_ZONE_HEADER}`,
  // PUT: saving a position draft replaces its payload at a known revision,
  // so `/position-drafts/[id]` takes PUT. Without it here the Expo web
  // preview's preflight would refuse every draft save. PATCH: a comment's
  // edit (`/games/shared/[id]/comments/[commentId]` and every topic's
  // `…/comments/[commentId]`), refused the same way without it.
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
} as const;

export function mobileJson(body: unknown, init: { status?: number } = {}): NextResponse {
  return NextResponse.json(body, { status: init.status ?? 200, headers: MOBILE_HEADERS });
}

export function mobileError(error: string, status: number): NextResponse {
  return mobileJson({ error }, { status });
}

/** The CORS preflight answer every mobile route exports as `OPTIONS`. */
export function mobilePreflight(): NextResponse {
  // A 204 may not carry a body, so this is not `mobileJson(null)`.
  return new NextResponse(null, { status: 204, headers: MOBILE_HEADERS });
}

/** The request's JSON body, or undefined when it is not JSON. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/**
 * The request's JSON body when it is an object, or undefined for anything
 * else (not JSON, an array, a bare value). The fields are untrusted: `K` names
 * the ones the route reads, each still `unknown`.
 */
export async function readJsonObject<K extends string>(
  request: Request
): Promise<Partial<Record<K, unknown>> | undefined> {
  const body = await readJsonBody(request);
  return isPlainObject(body) ? (body as Partial<Record<K, unknown>>) : undefined;
}

/** A field of `readJsonObject`'s body as a string, or undefined when it is absent or not one. */
export function stringField<K extends string>(
  body: Partial<Record<K, unknown>> | undefined,
  key: K
): string | undefined {
  const value = body?.[key];
  return typeof value === 'string' ? value : undefined;
}

/** A field of `readJsonObject`'s body as a number, or undefined when it is absent or not one. */
export function numberField<K extends string>(
  body: Partial<Record<K, unknown>> | undefined,
  key: K
): number | undefined {
  const value = body?.[key];
  return typeof value === 'number' ? value : undefined;
}

/**
 * Runs a handler body and turns an unexpected throw (database or network
 * trouble) into 503 `temporarilyUnavailable`, which the app retries. The
 * challenge routes are idempotent per attempt, so a retry is always safe.
 *
 * The throw is reported to Sentry, not only logged. Catching it here means
 * Next.js never sees it, so its `onRequestError` hook — the path that reports
 * an uncaught route error — stays silent, and the server Sentry config has no
 * console integration that would turn the log line into an event. Without
 * the report a mobile outage would show up only as retries in the app. The
 * `route` tag is `where`, so the events can be filtered per route.
 */
export async function withMobileErrors(
  where: string,
  run: () => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    return await run();
  } catch (error) {
    captureError(error, `[mobile-api] ${where}`, {
      tags: { feature: 'mobile-api', route: where },
    });
    return mobileError('temporarilyUnavailable', 503);
  }
}
