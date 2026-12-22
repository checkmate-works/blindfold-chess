import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest, NextResponse } from 'next/server';

import fg from 'fast-glob';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `proxy.ts` is the global edge middleware for the app. These tests pin
 * down the behaviors that must hold for every request that flows through
 * it:
 *
 *   1. The response carries a `Content-Security-Policy-Report-Only` header
 *      (and NOT an enforcing `Content-Security-Policy` — sending both would
 *      make the browser honour the enforcing one). The policy was downgraded
 *      to Report-Only in c6805b993; see the comment on `applyCspHeaders` in
 *      proxy.ts and GitHub issue #89 for the path back to enforcing.
 *   2. Dynamic routes get the per-request-nonce `script-src` variant (a
 *      fresh nonce per request); prerendered content routes get the
 *      static-content variant, whose cached HTML cannot carry a nonce. Next
 *      extracts the nonce from this response header to stamp its own
 *      scripts during a dynamic render — no Server Component reads it, so
 *      no `x-nonce` request header exists anymore.
 *   3. The response carries a `Report-To` header pointing at the
 *      `/api/csp-report` collector.
 *
 * `updateSession` is mocked so the tests do not require a live Supabase
 * instance. We echo back `requestHeaders` from the call so assertions can
 * verify what the forwarded request carries.
 */

let capturedRequestHeaders: Headers | undefined;
let mockAuthenticated = false;

vi.mock('@/lib/supabase/proxy', () => ({
  updateSession: vi.fn(
    async (_request: NextRequest, options: { requestHeaders?: Headers } = {}) => {
      capturedRequestHeaders = options.requestHeaders;
      const init = options.requestHeaders
        ? { request: { headers: options.requestHeaders } }
        : undefined;
      return { response: NextResponse.next(init), authenticated: mockAuthenticated };
    }
  ),
}));

vi.mock('@sentry/nextjs');

// Import AFTER the mock above so the module picks up the mocked dependency.
const { proxy, config } = await import('./proxy');

function makeRequest(path: string): NextRequest {
  return new NextRequest(new URL(path, 'https://example.test'));
}

function scriptSrcOf(response: Response): string | undefined {
  return response.headers
    .get('Content-Security-Policy-Report-Only')
    ?.split('; ')
    .find((d) => d.startsWith('script-src '));
}

describe('proxy', () => {
  beforeEach(() => {
    capturedRequestHeaders = undefined;
    mockAuthenticated = false;
  });

  it('sets a Report-Only CSP header with the per-request-nonce variant on dynamic routes', async () => {
    const response = await proxy(makeRequest('/en'));

    // CSP is currently Report-Only on purpose — see the comment on
    // `applyCspHeaders` in proxy.ts. Flipping to enforcing requires a
    // preview/staging surface to verify worker-src + 3rd-party loaders
    // (Stockfish, Maia, GA) in a real browser.
    const csp = response.headers.get('Content-Security-Policy-Report-Only');
    expect(csp).toBeTruthy();

    // Must NOT also be enforcing — sending both would force the browser to
    // honour the enforcing one, defeating the rollout strategy.
    expect(response.headers.get('Content-Security-Policy')).toBeNull();

    expect(csp).toMatch(/'nonce-[A-Za-z0-9+/]{22,24}={0,2}'/);
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it('serves the static-content variant (no nonce) on prerendered content routes', async () => {
    // /en/faq is SSG: its cached HTML cannot carry a per-request nonce, so
    // the nonce variant would flag every framework script as a violation.
    const scriptSrc = scriptSrcOf(await proxy(makeRequest('/en/faq')));

    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain("'nonce-");
    expect(scriptSrc).not.toContain("'strict-dynamic'");
    expect(scriptSrc).toContain("'unsafe-inline'");
  });

  it('keeps the nonce variant on auth-carrying surfaces', async () => {
    for (const path of ['/en/topics', '/admin', '/en/games/play']) {
      const scriptSrc = scriptSrcOf(await proxy(makeRequest(path)));
      expect(scriptSrc, path).toContain("'nonce-");
      expect(scriptSrc, path).not.toContain("'unsafe-inline'");
    }
  });

  it('generates a different nonce on every request', async () => {
    const cspA = (await proxy(makeRequest('/en'))).headers.get(
      'Content-Security-Policy-Report-Only'
    );
    const cspB = (await proxy(makeRequest('/en'))).headers.get(
      'Content-Security-Policy-Report-Only'
    );
    const nonceOf = (csp: string | null) => csp?.match(/'nonce-([^']+)'/)?.[1];

    expect(nonceOf(cspA)).toBeTruthy();
    expect(nonceOf(cspB)).toBeTruthy();
    expect(nonceOf(cspA)).not.toBe(nonceOf(cspB));
  });

  it('no longer forwards an x-nonce request header (no Server Component reads it)', async () => {
    // The old design threaded the nonce through `headers()` into layouts,
    // which forced every route dynamic. The bootstrap scripts are hash-
    // allowed now; reintroducing the header would invite that read back.
    await proxy(makeRequest('/en'));

    expect(capturedRequestHeaders).toBeDefined();
    expect(capturedRequestHeaders?.get('x-nonce')).toBeNull();
  });

  it('sets a Report-To header pointing at /api/csp-report', async () => {
    const response = await proxy(makeRequest('/en'));

    const reportTo = response.headers.get('Report-To');
    expect(reportTo).toBeTruthy();
    const parsed = JSON.parse(reportTo as string);
    expect(parsed.group).toBe('csp-endpoint');
    expect(parsed.endpoints).toEqual([{ url: '/api/csp-report' }]);
  });

  it('returns 404 for WP-probe paths without running the session refresh', async () => {
    const response = await proxy(makeRequest('/wp-login.php'));

    expect(response.status).toBe(404);
    expect(capturedRequestHeaders).toBeUndefined();
  });

  describe('access guards', () => {
    /**
     * The URL of each page under `(protected)/`, read from the route tree so
     * a new page is covered without being added here: route groups dropped,
     * dynamic segments filled in.
     */
    const protectedPaths = fg
      .sync('**/page.tsx', { cwd: join(__dirname, 'app/[locale]/(protected)') })
      .map((page) =>
        page
          .split('/')
          .slice(0, -1)
          .filter((segment) => !segment.startsWith('('))
          .map((segment) => (segment.startsWith('[') ? 'x' : segment))
          .join('/')
      )
      .sort();

    it('finds the protected pages', () => {
      expect(protectedPaths.length).toBeGreaterThanOrEqual(20);
    });

    it.each(protectedPaths)('sends a guest at /en/%s to sign-in', async (path) => {
      const response = await proxy(makeRequest(`/en/${path}`));

      expect(response.status).toBe(307);
      expect(new URL(response.headers.get('location') as string).pathname).toBe('/en/sign-in');
    });

    it.each(protectedPaths)('lets a signed-in visitor through to /en/%s', async (path) => {
      mockAuthenticated = true;

      const response = await proxy(makeRequest(`/en/${path}`));

      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
    });

    // 404, not a redirect to sign-in: a guest is not told the panel exists.
    // Whether a signed-in visitor is an admin is decided by the pages
    // (`requireAdminPage`), since the proxy only knows the session verifies.
    it.each(['/admin', '/admin/users', '/admin/users/x', '/Admin/reports'])(
      'answers 404 to a guest at %s',
      async (path) => {
        const response = await proxy(makeRequest(path));

        expect(response.status).toBe(404);
        expect(response.headers.get('location')).toBeNull();
      }
    );

    it('does not mistake a public path that starts like the admin one for it', async () => {
      const response = await proxy(makeRequest('/administrators'));

      expect(response.status).not.toBe(404);
    });
  });

  describe('embed surface', () => {
    const cspOf = (response: Response) =>
      response.headers.get('Content-Security-Policy-Report-Only');

    it('serves a pinned-language embed a request-invariant policy, since the CDN stores its body', async () => {
      const a = await proxy(makeRequest('/embed/g/abc123?lang=ja'));
      const b = await proxy(makeRequest('/embed/g/abc123?lang=ja'));

      expect(scriptSrcOf(a)).not.toContain("'nonce-");
      expect(scriptSrcOf(a)).toContain("'unsafe-inline'");
      expect(cspOf(a)).toBe(cspOf(b));
      // Still framable — the variant change must not touch frame-ancestors.
      expect(cspOf(a)).toContain('frame-ancestors *');
    });

    it('keeps the nonce policy on a negotiated embed, which renders per request', async () => {
      for (const path of ['/embed/g/abc123', '/embed/g/abc123?lang=fr']) {
        const response = await proxy(makeRequest(path));
        expect(scriptSrcOf(response), path).toContain("'nonce-");
        expect(cspOf(response), path).toContain('frame-ancestors *');
      }
    });

    it('does not refresh the session, so no Set-Cookie can reach a stored copy', async () => {
      const { updateSession } = await import('@/lib/supabase/proxy');
      vi.mocked(updateSession).mockClear();

      const response = await proxy(makeRequest('/embed/g/abc123?lang=ja&bg=dark'));

      expect(updateSession).not.toHaveBeenCalled();
      expect(response.headers.get('set-cookie')).toBeNull();
      // The layout still needs the query string it cannot otherwise see.
      expect(response.headers.get('x-middleware-request-x-search')).toBe('?lang=ja&bg=dark');
    });

    it('collapses a repeated lang to its first value before anything renders', async () => {
      const response = await proxy(makeRequest('/embed/g/abc123?lang=xx&view=plain&lang=ja'));

      expect(response.status).toBe(307);
      const location = new URL(response.headers.get('location') as string);
      expect(location.pathname).toBe('/embed/g/abc123');
      expect(location.searchParams.getAll('lang')).toEqual(['xx']);
      expect(location.searchParams.get('view')).toBe('plain');
    });
  });

  describe('post-auth return target', () => {
    const locationOf = (response: Response) => new URL(response.headers.get('location') as string);

    it('remembers the blocked destination when sending a guest to sign-in', async () => {
      const location = locationOf(await proxy(makeRequest('/en/mypage/challenges?page=2')));

      expect(location.pathname).toBe('/en/sign-in');
      expect(location.searchParams.get('next')).toBe('/en/mypage/challenges?page=2');
    });

    // The auth guard matches `/<anything>/mypage`, and the locale-prefix
    // redirect ahead of it deliberately lets two kinds of first segment
    // through: a supported locale in the wrong case and the top-level
    // segments of the route trees outside `[locale]`. Copying that segment
    // into the sign-in URL produced `/PT-BR/sign-in` and `/auth/sign-in`,
    // neither of which exists.
    it.each([
      ['/pt-BR/mypage', '/pt-BR/sign-in'],
      ['/PT-BR/mypage', '/pt-BR/sign-in'],
      ['/JA/mypage/challenges', '/ja/sign-in'],
      ['/auth/mypage', '/en/sign-in'],
    ])('sends a guest at %s to the sign-in page of a real locale', async (path, signIn) => {
      const location = locationOf(await proxy(makeRequest(path)));

      expect(location.pathname).toBe(signIn);
    });

    it('drops the RSC payload parameter from the return target', async () => {
      // A soft navigation fetches `?_rsc=<hash>`; carrying it through would
      // make the post-sign-in landing request the payload, not the page.
      const location = locationOf(await proxy(makeRequest('/en/mypage?_rsc=1a2b3c')));

      expect(location.searchParams.get('next')).toBe('/en/mypage');
    });

    // The proxy's `authenticated` is a JWT signature check, so it stays true
    // for a visitor whose session was ended on the Auth server until the
    // token expires. The sign-in page decides for itself (with the Auth
    // server's answer) whether to send a signed-in visitor on; a redirect
    // here would keep such a visitor from ever reaching the form, and loop
    // `/mypage` against the protected layout's redirect to `/sign-in`.
    it.each(['/en/sign-in', '/en/sign-in?next=%2Fen%2Fmypage', '/en/sign-up'])(
      'lets %s render even when the session cookie still verifies',
      async (path) => {
        mockAuthenticated = true;

        const response = await proxy(makeRequest(path));

        expect(response.status).toBe(200);
        expect(response.headers.get('location')).toBeNull();
      }
    );
  });

  // When an action is posted to a page whose bundle lacks it, Next.js
  // re-sends it server-side to the worker that has it, addressed by that
  // worker's route pattern, brackets and all. A 307 here makes Next.js answer
  // the browser with `{}` and status 200 instead of the action's result.
  describe('forwarded Server Action', () => {
    const forwardedUrl = new URL('/[locale]/games/play', 'https://example.test');

    function makeActionRequest(headers: Record<string, string>): NextRequest {
      return new NextRequest(forwardedUrl, { method: 'POST', headers });
    }

    it('reaches the route pattern it was forwarded to instead of a locale redirect', async () => {
      const response = await proxy(
        makeActionRequest({ 'next-action': 'abc123', 'x-action-forwarded': '1' })
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
      expect(capturedRequestHeaders?.get('x-pathname')).toBe('/[locale]/games/play');
    });

    it.each([
      ['an action the browser posted itself', { 'next-action': 'abc123' }],
      ['a request claiming to be forwarded without an action', { 'x-action-forwarded': '1' }],
    ])('still sends %s to a locale', async (_label, headers) => {
      const response = await proxy(makeActionRequest(headers));

      expect(response.status).toBe(307);
    });
  });
});

/**
 * Route handlers under `/api/` are called by clients the proxy would get in
 * the way of — an uptime monitor probing `/api/health` unauthenticated, cron
 * invocations, browsers posting CSP reports — and do their own auth where
 * they need it. The proxy runs for them only if the matcher says so, so the
 * exclusion is pinned here rather than trusted to the regex by eye.
 */
describe('proxy matcher', () => {
  it.each(['/api/health', '/api/csp-report', '/api/cron/reap-old-feed-items'])(
    'does not run for route handler %s',
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    }
  );

  it('still runs for locale pages', () => {
    expect(unstable_doesMiddlewareMatch({ config, url: '/en' })).toBe(true);
  });
});
