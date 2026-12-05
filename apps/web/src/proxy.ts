import { type NextRequest, NextResponse } from 'next/server';

import { DEFAULT_LOCALE } from '@/config';
import { needsLocalePrefix } from '@/i18n/locale-path';
import { negotiateLocale } from '@/i18n/negotiate-locale';
import { findSupportedLocale } from '@/i18n/supported-locale';

import { refreshAdsHiddenCookieOnResponse } from '@/lib/ads/ads-hidden-cookie-writer';
import { returnTargetFor, withReturnPath } from '@/lib/auth-return-path';
import { embedLangNeedsCollapse, isCdnCacheableEmbedRequest } from '@/lib/games/embed-cdn-cache';
import {
  type ScriptPolicy,
  buildCspHeader,
  buildReportToHeader,
  buildReportingEndpointsHeader,
  generateCspNonce,
} from '@/lib/security/csp';
import { isFramablePath } from '@/lib/security/framing';
import { isStaticContentPath } from '@/lib/security/static-content-paths';
import { captureError } from '@/lib/sentry/capture-error';
import { updateSession } from '@/lib/supabase/proxy';

const BLOCKED_PATHS = [
  '/wp-admin',
  '/wp-login.php',
  '/wp-content',
  '/wp-includes',
  '/xmlrpc.php',
  '/wp-cron.php',
  '/.env',
  '/.git',
  '/phpinfo',
  '/phpmyadmin',
  '/administrator',
];

const AUTH_REQUIRED_PATHS = ['/mypage'];
const ADMIN_PATH = '/admin';
// Path (after the locale segment) for which the proxy refreshes the
// `bfc_ads_hidden` cookie on the outgoing response. Kept narrow on purpose:
// ordinary authenticated page loads are already covered by `getSessionUser()`
// (called from `AuthProvider`), so we only need to handle the few entry
// points that DON'T go through the auth provider mount — chiefly the Stripe
// Billing Portal's `return_url`, which lands here after a cancellation or
// reactivation the webhook has just mirrored, so the cookie must reflect the
// change before the page renders. (The Checkout `success_url` used to land
// here too; it now goes through `/api/stripe/checkout/return`, which sets
// the cookie itself.)
const ADS_COOKIE_REFRESH_PATH = '/mypage/subscription';

function isBlockedPath(pathname: string): boolean {
  return BLOCKED_PATHS.some(
    (blocked) => pathname === blocked || pathname.startsWith(blocked + '/')
  );
}

function isAuthRequiredPath(pathname: string): boolean {
  return AUTH_REQUIRED_PATHS.some((path) => {
    const pattern = new RegExp(`^/[^/]+${path}(/.*)?$`);
    return pattern.test(pathname);
  });
}

function isAdminPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return lower === ADMIN_PATH || lower.startsWith(ADMIN_PATH + '/');
}

/**
 * Whether the request is a Server Action that Next.js forwarded from one
 * route's worker to another's, which must reach the app exactly as addressed.
 *
 * The client posts an action to whatever URL the router is on when the action
 * runs, not to the page that imported it. When that page's bundle does not
 * contain the action, Next.js re-sends the request from the server to a
 * worker that does, addressed by that worker's route pattern rather than a
 * concrete URL (`/[locale]/games/play`), with `x-action-forwarded: 1` set.
 * That request comes back through this proxy, and its first segment is not a
 * locale, so the locale-prefix redirect below would answer it with a 307.
 * Next.js forwards with `redirect: 'manual'` and treats any non-RSC answer as
 * a failed forward: it replies to the browser with `{}` as JSON and status
 * 200, which the client router rejects as "An unexpected response was
 * received from the server." The action never runs.
 *
 * The usual way to get there is an action fired just as the player leaves a
 * page: a finished AI game reports its result (`saveGameResult`) from an
 * effect, and if the player has already pressed "New game" the router queues
 * the action behind that navigation and posts it to `/games/new/standard`,
 * whose bundle does not include it. Sentry recorded this as
 * BLINDFOLD-CHESS-WEB-6X: the POST to `/en/games/new/standard` answered 200 and
 * the Exp grant was lost.
 *
 * Next.js routes a forwarded action to the pattern on purpose and skips the
 * `dynamicParams = false` 404 for action requests, so letting it through is
 * all it needs. Both headers can be sent by anyone, and that is fine: the
 * redirect is a convenience for hand-typed URLs, not an access control, and a
 * request that skips it only reaches the route it named.
 */
function isForwardedServerActionRequest(request: NextRequest): boolean {
  return request.headers.has('next-action') && request.headers.get('x-action-forwarded') === '1';
}

function isAdsCookieRefreshPath(pathname: string): boolean {
  const pattern = new RegExp(`^/[^/]+${ADS_COOKIE_REFRESH_PATH}(/.*)?$`);
  return pattern.test(pathname);
}

/**
 * The `script-src` variant for a request.
 *
 * A per-request nonce only works when the HTML is rendered for that request:
 * Next copies the nonce from this header into the scripts it emits, so HTML
 * that is shared between requests would carry some earlier request's nonce
 * under this one's header. Two kinds of response are shared and get the
 * static-content variant instead:
 *
 * - prerendered (SSG/ISR) content routes — see
 *   `@/lib/security/static-content-paths` and the module doc in
 *   `@/lib/security/csp`;
 * - embeds stored by the CDN — see `@/lib/games/embed-cdn-cache`. The header
 *   is still stamped per request (the proxy runs ahead of the CDN), but it is
 *   request-invariant, so a stored body always matches it.
 */
function scriptPolicyFor(request: NextRequest): ScriptPolicy {
  const { pathname, searchParams } = request.nextUrl;
  return isStaticContentPath(pathname) || isCdnCacheableEmbedRequest(pathname, searchParams)
    ? { mode: 'static-content' }
    : { mode: 'per-request-nonce', nonce: generateCspNonce() };
}

/**
 * Apply CSP + reporting endpoint headers to a response, given its
 * `script-src` variant (see {@link scriptPolicyFor}) and path.
 *
 * The path decides `frame-ancestors`: the embed surface is meant to be put in
 * someone else's `<iframe>`, everything else must not be. See
 * `@/lib/security/framing`, which the static `X-Frame-Options` rule in
 * `next.config.ts` mirrors.
 *
 * Extracted into a helper so every `return` branch below can stamp the
 * headers consistently. The CSP is currently emitted as `Report-Only` — the
 * browser does NOT block violations, but POSTs them to `/api/csp-report` via
 * the `report-to` / `report-uri` directives for observability. The plan is to
 * flip to enforcing (`Content-Security-Policy`) once we have a preview/staging
 * environment where the real-browser surface (Stockfish / Maia web workers,
 * Google Analytics) can be verified.
 * Tracking: GitHub issue #89.
 *
 * Both `Reporting-Endpoints` (the modern Structured-Fields header) and
 * `Report-To` (its deprecated JSON predecessor) are emitted concurrently so
 * supporting browsers use the former while older ones keep working.
 */
function applyCspHeaders(
  response: NextResponse,
  scriptPolicy: ScriptPolicy,
  pathname: string
): NextResponse {
  response.headers.set(
    'Content-Security-Policy-Report-Only',
    buildCspHeader(scriptPolicy, { allowFraming: isFramablePath(pathname) })
  );
  response.headers.set('Reporting-Endpoints', buildReportingEndpointsHeader());
  response.headers.set('Report-To', buildReportToHeader());
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isBlockedPath(pathname)) {
    return NextResponse.json(null, { status: 404 });
  }

  // Complete a missing locale prefix (`/games/new` -> `/ja/games/new`) before
  // anything else touches the request. See `needsLocalePrefix()` for what is
  // and is not redirected, and why this is not next-intl's middleware.
  //
  // Runs ahead of `updateSession()` so a redirect costs no auth round-trip,
  // and carries no CSP headers on purpose — the response has no body to apply
  // a script policy to.
  //
  // 307, not 301: the destination depends on `Accept-Language`, so a shared
  // cache must not pin one language's answer for every visitor. `Vary` says
  // the same thing to anything that caches despite the 307.
  //
  // A forwarded Server Action is addressed by route pattern and is exempt;
  // see `isForwardedServerActionRequest()`.
  if (needsLocalePrefix(pathname) && !isForwardedServerActionRequest(request)) {
    const locale = negotiateLocale(request.headers.get('accept-language'));
    const localizedUrl = request.nextUrl.clone();
    localizedUrl.pathname = `/${locale}${pathname}`;
    const redirect = NextResponse.redirect(localizedUrl, 307);
    redirect.headers.set('Vary', 'Accept-Language');
    return redirect;
  }

  // One `lang` per embed URL, before anything renders or is cached — see
  // `embedLangNeedsCollapse()`. The first value is kept because that is the
  // one the embed itself honours, so the redirect never changes what the
  // reader would have seen. No CSP headers, as with the redirect above.
  const firstLang = request.nextUrl.searchParams.get('lang');
  if (firstLang !== null && embedLangNeedsCollapse(pathname, request.nextUrl.searchParams)) {
    const collapsedUrl = request.nextUrl.clone();
    collapsedUrl.searchParams.set('lang', firstLang);
    return NextResponse.redirect(collapsedUrl, 307);
  }

  // On dynamic routes this carries a per-request nonce, which Next.js
  // extracts from the `Content-Security-Policy(-Report-Only)` header (set in
  // `applyCspHeaders` below) and stamps on the scripts it emits during a
  // dynamic render — no Server Component reads it. The app's own inline
  // bootstrap scripts are allowed by `'sha256-...'` hash sources instead (see
  // `@/lib/security/inline-script-hashes`), precisely so that no layout needs
  // a `headers()` call that would force dynamic rendering.
  const scriptPolicy = scriptPolicyFor(request);
  const requestHeaders = new Headers(request.headers);
  // Expose the request pathname to Server Components via `headers()`. Layouts
  // use it to pick a route-appropriate Suspense fallback (loading skeleton),
  // which a layout cannot otherwise derive (layouts only receive their own
  // segment's params, not the active child path).
  requestHeaders.set('x-pathname', pathname);
  // Likewise the query string. Layouts receive neither `searchParams` nor the
  // URL, and the embed layout needs `?lang` / `?bg` to emit the right
  // `<html lang>` and theme class in the SSR'd markup — the theme has to be on
  // the element before first paint, so resolving it in the page below is too
  // late. Includes the leading `?`, or is empty when there is no query.
  requestHeaders.set('x-search', request.nextUrl.search);

  // The embed surface never refreshes the session. It reads no cookie and
  // renders nothing per user, so the refresh would only cost a claims check
  // per iframe load — and it can answer with `Set-Cookie`, which must never
  // ride on a response the CDN stores for every reader of that URL.
  if (isFramablePath(pathname)) {
    return applyCspHeaders(
      NextResponse.next({ request: { headers: requestHeaders } }),
      scriptPolicy,
      pathname
    );
  }

  const { response, authenticated, userId } = await updateSession(request, { requestHeaders });

  // Return 404 for unauthenticated admin access to hide admin panel existence
  if (isAdminPath(pathname) && !authenticated) {
    return applyCspHeaders(new NextResponse(null, { status: 404 }), scriptPolicy, pathname);
  }

  // Redirect unauthenticated users away from auth-required pages, remembering
  // where they were headed so signing in resumes it. This guard runs ahead of
  // the equivalent ones in `(protected)/layout.tsx` and `getAuthenticatedUser`,
  // so for `/mypage/*` it is the only one that actually fires.
  if (isAuthRequiredPath(pathname) && !authenticated) {
    // The first segment is not necessarily a locale here. The auth pattern
    // accepts any segment before `/mypage`, and `needsLocalePrefix` passes
    // through both a mis-cased locale (`/PT-BR/mypage`, left to 404 rather
    // than canonicalized) and the route trees outside `[locale]`
    // (`/auth/mypage`). Copied verbatim, either would send the guest to a
    // sign-in page that does not exist. The return target keeps the path as
    // requested: only the page we choose to send them to is ours to correct.
    const locale = findSupportedLocale(pathname.split('/')[1] ?? '') ?? DEFAULT_LOCALE;
    const signInUrl = new URL(
      withReturnPath(`/${locale}/sign-in`, returnTargetFor(pathname, request.nextUrl.search)),
      request.url
    );
    return applyCspHeaders(NextResponse.redirect(signInUrl), scriptPolicy, pathname);
  }

  // There is deliberately no "already signed in, leave `/sign-in`" redirect
  // here; `resolveAuthPageEntry` does it in the page instead.
  //
  // `authenticated` comes from `getClaims()`, which only checks the JWT's
  // signature and expiry. It cannot see that the session behind the token was
  // ended on the Auth server — signed out on another device, account deleted —
  // so for up to one token lifetime it still says "signed in" for a visitor
  // every page treats as anonymous (pages ask the Auth server via `getUser()`).
  // Concluding "not signed in" from a missing or invalid JWT is always safe,
  // which is why the guards above stay. Concluding "signed in" is not: with
  // this redirect in place such a visitor could never reach the sign-in form
  // (the header link bounced straight back to `?next=`), and `/mypage` looped
  // forever between the layout's redirect to `/sign-in?next=/mypage` and this
  // one sending it back.

  // Refresh the `bfc_ads_hidden` cookie on the response when the user is
  // navigating to `/mypage/subscription` (including the Billing Portal's
  // `return_url`).
  // Server Components cannot mutate cookies during render under Next.js 16,
  // so the previous in-page `refreshAdsHiddenCookie()` Server Action call
  // has been moved here. See `@/lib/ads/ads-hidden-cookie-writer.ts` for the
  // overall design rationale.
  //
  // A transient failure (DB blip, Supabase outage) is isolated so the page
  // still renders: the cookie is left at its previous value, which
  // self-corrects on the next visit. The error is reported to Sentry so the
  // regression is observable.
  if (isAdsCookieRefreshPath(pathname)) {
    try {
      await refreshAdsHiddenCookieOnResponse(response, userId);
    } catch (error) {
      captureError(error, '[proxy] failed to refresh the ads-hidden cookie');
    }
  }

  return applyCspHeaders(response, scriptPolicy, pathname);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - api/ (route handlers manage their own auth via @supabase/ssr,
     *   which refreshes tokens on demand; running the proxy for every
     *   /api/* call doubles up auth.getUser() and adds an Edge Middleware
     *   invocation per request)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     * - icon.png, apple-icon.png (icon files)
     * - manifest.webmanifest (PWA manifest)
     * - common static asset extensions served from `/public/` (e.g.
     *   /stockfish.wasm, og-image, svg). These bypass /_next/static so
     *   they need an explicit extension allowlist.
     */
    '/((?!_next/static|_next/image|api/|favicon\\.ico|sitemap\\.xml|robots\\.txt|icon\\.png|apple-icon\\.png|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|wasm|map|txt|onnx)).*)',
  ],
};
