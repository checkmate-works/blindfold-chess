import { APP_INSTALL_BOOTSTRAP_SCRIPT } from './app-install-banner-script';

// No-flash app install banner bootstrap. Reads the User-Agent and the stored
// dismissal and, when this visitor should see a banner, flags
// `<html data-app-install="ios|android-beta">` so the matching CSS rule
// (defined in the inline <style> block of each root layout) displays that
// variant before first paint. The rules for who sees what are on
// `./app-install-banner-script.ts`.
//
// This is intentionally a Server Component, parallel to ThemeScript and
// ConsentBootstrapScript. The <script> must be in the SSR'd HTML so it
// executes synchronously while the browser parses <head>, before first paint.
//
// The script text is a build-time constant allowed by the CSP via a
// `'sha256-...'` source expression — no per-request nonce, so mounting it
// never forces dynamic rendering.
//
// React 19 / Next.js 16 dev-mode emits an "Encountered a script tag while
// rendering React component" warning for inline <script>s in <head>. The
// warning is silenced once at the page level by a console.error filter
// installed inline at the top of `ThemeScript`, which is rendered first in
// <head>. The `'use client'` + `typeof window` null-on-client pattern is not
// an alternative: it causes a positional hydration mismatch on the <head>
// siblings (see `@/lib/theme/ThemeScript.tsx`).
export function AppInstallBootstrapScript() {
  return (
    <script
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: APP_INSTALL_BOOTSTRAP_SCRIPT }}
    />
  );
}
