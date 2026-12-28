import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

import { withSentryConfig } from '@sentry/nextjs';
import os from 'node:os';

// In development only, allow HMR / dev-resource requests from this machine's
// LAN IPv4 addresses so the dev server can be opened from other devices on the
// same network (e.g. a phone at http://192.168.x.x:3100). Computed at startup
// from `os.networkInterfaces()` rather than hardcoded, so a DHCP-reassigned IP
// produces no git diff and needs no config edit — just restart `next dev`.
// Returns [] outside development, so it is a no-op (and adds no overhead) in
// production builds.
function devLanOrigins(): string[] {
  if (process.env.NODE_ENV !== 'development') return [];
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((net) => net != null && net.family === 'IPv4' && !net.internal)
    .map((net) => net!.address);
}

// NOTE: Content-Security-Policy is intentionally NOT defined here.
//
// Static headers declared via `next.config.ts#headers()` cannot carry a
// per-request value, but the enforcing CSP needs a `'nonce-<random>'`
// entry in `script-src` that is unique to each response. The CSP — together
// with its matching `Report-To` header — is built in `src/lib/security/csp.ts`
// and stamped onto every response by `src/proxy.ts`.
//
// All other security headers below (X-Frame-Options, X-Content-Type-Options,
// Permissions-Policy, Referrer-Policy, HSTS) are request-invariant and stay
// here so they also cover routes that bypass the proxy matcher (static
// assets, `_next/static/*`, etc.).

const nextConfig: NextConfig = {
  // Enable React strict mode for better development experience
  reactStrictMode: true,

  // Do not add the `X-Powered-By: Next.js` response header: nothing reads it,
  // so it is one header less on every response.
  poweredByHeader: false,

  // `pnpm bundle-licenses` turns browser source maps on: it reads them to
  // list the open-source packages the client bundle is made of. A normal
  // build must leave the option unset rather than `false`: `withSentryConfig`
  // enables the maps for a Turbopack build only while it is `undefined`, then
  // uploads them to Sentry and deletes them, so none is served from
  // `/_next/static`. An explicit `false` stops that, and client stack traces
  // in Sentry stay minified.
  productionBrowserSourceMaps: process.env.BUNDLE_LICENSES === '1' ? true : undefined,

  // Allow cross-origin dev-resource (HMR) requests from LAN devices. See
  // `devLanOrigins()` above — dev-only, auto-detected, no-op in production.
  allowedDevOrigins: devLanOrigins(),

  // Increase timeout for SSG pages with heavy DB queries (e.g., glossary category pages)
  staticPageGenerationTimeout: 120,

  experimental: {
    // Nudge coding agents to upgrade Next.js when the installed version is
    // affected by a published security advisory. 'security' limits the nudge
    // to advisory-driven upgrades: 'latest' would also chase every stable
    // release and 'experimental-future' would adopt Future Defaults.
    agentUpgrade: 'security',
  },

  // Optimize images from external sources (Supabase Storage avatars, etc.).
  //
  // `formats`, `deviceSizes`, and `imageSizes` are the three knobs that
  // multiply Vercel "Image Optimization Transformation" usage — every
  // (URL × format × size) tuple is billed once.
  //
  // - `formats: ['image/webp']`: drop AVIF. AVIF compresses ~20–30% better
  //   than WebP, but every served image becomes a separate transformation,
  //   so the variant cost outweighs the bandwidth win at our scale. WebP is
  //   universally supported by every browser this app cares about.
  // - `deviceSizes`: keep just the breakpoints we actually use. The default
  //   array has 8 entries (640–3840); 4K/QHD displays will accept the 1920
  //   variant with only a marginal blur on huge desktops, which is an
  //   acceptable trade for halving variants on responsive images.
  // - `imageSizes`: covers fixed-width thumbnails / logos / small icons.
  //   User avatars are pre-resized to 256×256 WebP at upload time and
  //   served `unoptimized`, so the avatar size buckets (24/32/48/64) are no
  //   longer needed in this list — only the remaining fixed-size images
  //   (Header 40px logo, hero 120px icons, etc.) drive this.
  images: {
    formats: ['image/webp'],
    deviceSizes: [640, 1024, 1920],
    imageSizes: [16, 32, 64, 128, 256],
    remotePatterns: (() => {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!supabaseUrl) return [];
      const url = new URL(supabaseUrl);
      return [
        {
          protocol: url.protocol.replace(':', '') as 'http' | 'https',
          hostname: url.hostname,
          port: url.port,
          pathname: '/storage/v1/object/public/**',
        },
      ];
    })(),
  },

  // Optimize production builds
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },

  // Note: `experimental.optimizeCss` was removed on 2026-04-25.
  // It depends on `critters`, which is deprecated upstream (vercel/next.js#72036)
  // and does not support the App Router's streaming model
  // (vercel/next.js discussion #59989), so it has been a no-op on this codebase.
  // Removing it also eliminates the boot-time `Cannot resolve 'critters'`
  // ModuleBuildError under Turbopack. The official successor is
  // `experimental.inlineCss` — adopt deliberately if FCP gain on first-load
  // outweighs the loss of stylesheet caching for returning visitors.

  // Permanent redirects for renamed routes
  // TODO: Remove this redirect after ~3-6 months (added 2026-02-16).
  //       Once Google Search Console shows no traffic to /game/new, it is safe to remove.
  //
  // NOTE ON LOCALE REDIRECTS:
  // Locale-less in-app paths (e.g. `/learn` -> `/en/learn`) are completed by the
  // proxy, NOT here: the target locale depends on the request's `Accept-Language`,
  // which a static `redirects()` entry cannot read. See `needsLocalePrefix()` in
  // `src/i18n/locale-path.ts` for the rules — chiefly that `/` is excluded, since
  // the Landing Page (app/(landing)/page.tsx) serves every language at the bare
  // root. That exclusion is also why next-intl's own middleware is not used.
  //
  // Every `source` below carries an explicit `/:locale` prefix, so a locale-less
  // old URL resolves in two hops: the proxy completes the locale, then the rule
  // below maps the renamed path (`/game/new` -> `/en/game/new` -> `/en/games/new`).
  async redirects() {
    return [
      {
        source: '/:locale/game/new',
        destination: '/:locale/games/new',
        permanent: true,
      },
      {
        source: '/:locale/play',
        destination: '/:locale/games/play',
        permanent: true,
      },
      {
        source: '/:locale/play/result',
        destination: '/:locale/games/play/result',
        permanent: true,
      },
      {
        source: '/:locale/play/postmortem',
        destination: '/:locale/games/play/postmortem',
        permanent: true,
      },
      {
        source: '/:locale/play/error',
        destination: '/:locale/games/play/error',
        permanent: true,
      },
      // Redirect old /@/username URLs to /u/username.
      // Originally the URL scheme used /@/username, but @ is a reserved character
      // in Next.js App Router (it denotes parallel routes), which caused client-side
      // navigation to fail with route resolution errors (404). The scheme was migrated
      // to /u/username, and this redirect ensures old links and search engine entries
      // continue to work. (added 2026-04-09)
      {
        source: '/:locale/@/:username/:path*',
        destination: '/:locale/u/:username/:path*',
        permanent: true,
      },
      // Rank guide URL migration (added 2026-04-11).
      // Moved textbook-like guide content from /ranks/:slug/guide to an
      // independent guides hub. Destinations were updated in place when the
      // hub itself moved under /dojo (see the dojo namespace migration below)
      // so old links resolve in a single hop instead of chaining redirects.
      // These rules MUST stay ABOVE the generic /:locale/ranks/:path* rule:
      // redirects are first-match, and the generic rule would otherwise send
      // /ranks/5kyu/guide to the nonexistent /dojo/ranks/5kyu/guide.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/ranks/:slug/guide',
        destination: '/:locale/dojo/guides/:slug',
        permanent: true,
      },
      {
        source: '/:locale/ranks/:slug/guide/:page(\\d+)',
        destination: '/:locale/dojo/guides/:slug/:page',
        permanent: true,
      },
      // The last step of creating a problem moved (added 2026-12-28): the
      // read-only preview became the details step. Only a tab that was in the
      // middle of a create flow during the deploy asks for the old path; its
      // work is in sessionStorage, and `?draft=` is carried over, so it goes
      // on from there. Safe to remove after a month.
      {
        source: '/:locale/practice/:kind(puzzle|position-memory)/new/preview',
        destination: '/:locale/practice/:kind/new/details',
        permanent: false,
      },
      // Dojo namespace migration (added 2026-07-21).
      // /ranks and /guides moved under /dojo: they are both facets of the
      // belt-progression section (credentials vs curriculum), and nesting
      // them makes the dojo hub structurally discoverable via breadcrumbs.
      // The guides hub also dropped its middle `ranks` segment
      // (/guides/ranks/5kyu -> /dojo/guides/5kyu) — inside the dojo
      // namespace, guides are the rank curriculum by definition.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/guides/ranks/:path*',
        destination: '/:locale/dojo/guides/:path*',
        permanent: true,
      },
      {
        source: '/:locale/guides',
        destination: '/:locale/dojo/guides',
        permanent: true,
      },
      {
        source: '/:locale/ranks/:path*',
        destination: '/:locale/dojo/ranks/:path*',
        permanent: true,
      },
      // Coin economy retirement (added 2026-11-23).
      // The in-app currency was removed for lack of use, and its pages with
      // it: the public explainer (/coin, linked from the footer and the mobile
      // tab bar, and indexed) and the personal wallet (/mypage/coins, and
      // /mypage/points before it). The explainer lands on the FAQ, the wallet
      // on the dashboard it hung off, so bookmarks, search results and
      // previously-sent notification links still resolve.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/coin',
        destination: '/:locale/faq',
        permanent: true,
      },
      {
        source: '/:locale/mypage/coins',
        destination: '/:locale/mypage',
        permanent: true,
      },
      {
        source: '/:locale/mypage/points',
        destination: '/:locale/mypage',
        permanent: true,
      },
      // Pricing page replaced by the support page (added 2026-12-04).
      // The paid plan that unlocked AI review generation was retired: every
      // feature is free, and paying is optional support with no perks, so
      // there are no plans left to price. /pricing is linked from outside
      // the site and was listed in the sitemap, so it lands on /support,
      // the page that took over its job of taking payments.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/pricing',
        destination: '/:locale/support',
        permanent: true,
      },
      // Puzzle / position-memory suggestions URL migration (added 2026-07-20).
      // The sub-page was renamed from /edit-requests to /suggestions: it only
      // ever handled chunk-tag suggestions from other users, and the old name
      // read as "this puzzle's own edit history" once a genuine content
      // edit-history page shipped at /history. `chunks/[slug]/edit-requests`
      // is unaffected — chunk edit requests propose real title/description
      // edits, so that name still describes what it does.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/practice/puzzle/:id/edit-requests',
        destination: '/:locale/practice/puzzle/:id/suggestions',
        permanent: true,
      },
      {
        source: '/:locale/practice/position-memory/:id/edit-requests',
        destination: '/:locale/practice/position-memory/:id/suggestions',
        permanent: true,
      },
      // Learn category pages retired (added 2026-12-20).
      // /learn became the app's learn contents, grouped by rank, so the
      // per-category article lists (/learn/notation, /learn/coordinates, …)
      // were removed; an article keeps its /learn/<category>/<slug> URL.
      // A category page lands on the contents, where its articles are.
      // Safe to remove after 6 months if Search Console shows no traffic.
      {
        source: '/:locale/learn/:category(notation|coordinates|moves|memory|practice)',
        destination: '/:locale/learn',
        permanent: true,
      },
    ];
  },

  // NOTE: The rewrites() block that mapped /@/username to /profile/username has been removed.
  // The URL scheme was changed from /@/username to /u/username because @ is a reserved
  // character in Next.js App Router (used for parallel routes), which caused client-side
  // navigation to fail with 404 errors. See the redirect rule above for the /@/ -> /u/ migration.

  // Security headers
  async headers() {
    return [
      {
        // Everything EXCEPT the embed surface (`/embed/...`), which exists to
        // be framed by other sites — see `src/lib/security/framing.ts` for why
        // that is safe and what enforces the same split in the CSP. The prefix
        // is repeated as a literal because `source` patterns are resolved
        // before the app's module graph exists, so this file cannot import the
        // constant; `framing.test.ts` asserts the two never drift.
        //
        // X-Frame-Options has no "allow any origin" value (`ALLOW-FROM` was
        // never implemented by Chrome and is dropped from the spec), so
        // permitting the embed means not emitting the header for it at all.
        source: '/:path((?!embed$|embed/).*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
        ],
      },
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-XSS-Protection',
            value: '0',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
      {
        // Stockfish WASM binary is content-hashed by filename (effectively immutable)
        // and only loaded for a game against it or when a puzzle author turns it on. Cache aggressively so returning
        // players don't re-download the 6.9 MB binary on every session.
        source: '/stockfish.wasm',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        // CDN copy of an embed whose language is pinned by `?lang=` — see
        // `src/lib/games/embed-cdn-cache.ts` for why only then, why this
        // header rather than `Cache-Control`, and the TTL. The value is
        // `EMBED_CDN_CACHE_CONTROL` and the locales are `SUPPORTED_LOCALES`,
        // repeated as literals for the same reason as the embed prefix above;
        // `embed-cdn-cache.test.ts` asserts neither drifts.
        //
        // The explicit `^…$` is redundant under Next's own matcher, which
        // anchors `value` itself, but the rule is re-evaluated by Vercel's
        // router on deploy and an unanchored `en` would also match `?lang=xen`
        // — a value the page does not accept and therefore negotiates.
        source: '/embed/:path*',
        has: [{ type: 'query', key: 'lang', value: '^(?:en|es|pt-BR|ja)$' }],
        headers: [
          {
            key: 'Vercel-CDN-Cache-Control',
            value: 's-maxage=300, stale-while-revalidate=900',
          },
        ],
      },
      // NOTE: Cache headers for the Maia ONNX model are set inside the
      // /api/engines/maia/[file] handler itself, not here. The model is
      // no longer a public static asset — it's served from a server-only
      // directory through an auth-gated route, and the response is marked
      // `Cache-Control: private, immutable` so the browser caches per-user
      // without polluting any shared CDN tier.
    ];
  },
  // The Maia ONNX model lives outside `public/` (in `engines/maia/`) so
  // that the only access path is the auth-gated route handler. Next.js
  // does not auto-trace files outside the source tree, so we have to tell
  // it explicitly to bundle the directory into the Vercel Function
  // artifact for the route handler. Without this, `readFile` would 404
  // at runtime even though the file exists at build time.
  //
  // The key is a glob, so the route is written with `*`, not `[file]`:
  // brackets are a character class, and `/api/engines/maia/[file]` matched
  // no route. That went unnoticed while Turbopack traced the directory on
  // its own from the `process.cwd()` path in load-maia-model.ts; that path
  // now carries `turbopackIgnore` (the reason is beside it), which leaves
  // this entry as the only thing that ships the model. To check after a
  // change here: `next build`, then look for the .onnx file in
  // `.next/server/app/api/engines/maia/[file]/route.js.nft.json`. Do it in
  // the main checkout: through a worktree's `engines` symlink the glob
  // finds nothing.
  outputFileTracingIncludes: {
    '/api/engines/maia/*': ['./engines/maia/**/*'],
  },
};

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Wrap with Sentry configuration
export default withSentryConfig(withNextIntl(nextConfig), {
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  // Source maps are uploaded only if SENTRY_AUTH_TOKEN is set
  // org and project can be undefined if not uploading source maps
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Only print logs for uploading source maps in CI
  silent: true,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Sentry React component annotation, Turbopack edition.
  // Replaced the deprecated `reactComponentAnnotation` option on 2026-04-25:
  // the legacy option is webpack-only; under Turbopack it was a silent no-op.
  // `_experimental.turbopackReactComponentAnnotation` is the documented
  // Turbopack equivalent (Sentry Build Options reference).
  //
  // Note: `disableLogger` was also removed in the same change. Sentry's
  // tree-shaking options are not supported for Turbopack builds; the
  // option was a no-op on this stack. The bundle-size cost of leaving
  // debug logger statements in is small (they are runtime-gated on
  // `debug: false`, set in sentry.server.config.ts).
  _experimental: {
    turbopackReactComponentAnnotation: {
      enabled: true,
    },
  },

  // Configure source maps
  sourcemaps: {
    disable: !process.env.SENTRY_AUTH_TOKEN, // Only upload if auth token is present
  },
});
