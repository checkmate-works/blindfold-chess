import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The app install banner works only when three pieces sit in the same root
 * layout: the bootstrap script in `<head>` (sets `<html data-app-install>`),
 * the CSS in the inline `<style>` (hides every variant but the named one),
 * and the banner itself at the top of `<body>`. Any one missing fails
 * silently — no banner, or every variant hidden forever, or (without the CSS)
 * both variants shown to every visitor including desktop. Both root layouts
 * carry all three; the embed layout deliberately carries none.
 */
const ROOT_LAYOUTS = [
  { name: '[locale]/layout.tsx', path: resolve(__dirname, '[locale]/layout.tsx') },
  { name: '(landing)/layout.tsx', path: resolve(__dirname, '(landing)/layout.tsx') },
] as const;

describe.each(ROOT_LAYOUTS)('$name', ({ path }) => {
  const source = readFileSync(path, 'utf8');

  it('mounts the bootstrap script in <head>, after the consent bootstrap', () => {
    expect(source).toMatch(
      /import\s*\{\s*AppInstallBootstrapScript\s*\}\s*from\s*['"]@\/lib\/app-install-banner\/AppInstallBootstrapScript['"]/
    );
    const script = source.search(/<AppInstallBootstrapScript\s*\/>/);
    const consent = source.search(/<ConsentBootstrapScript\s*\/>/);
    const headEnd = source.indexOf('</head>');
    expect(script).toBeGreaterThan(consent);
    expect(consent).toBeGreaterThan(-1);
    expect(script).toBeLessThan(headEnd);
  });

  it('inlines the variant CSS into the <head> style block', () => {
    expect(source).toMatch(
      /import\s*\{\s*APP_INSTALL_BANNER_CSS\s*\}\s*from\s*['"]@\/lib\/app-install-banner\/app-install-banner-script['"]/
    );
    const css = source.indexOf('${APP_INSTALL_BANNER_CSS}');
    expect(css).toBeGreaterThan(source.indexOf('<style'));
    expect(css).toBeLessThan(source.indexOf('</head>'));
  });

  it('renders the banner first thing in <body>, after the environment ribbon', () => {
    expect(source).toMatch(
      /import\s*\{\s*AppInstallBanner\s*\}\s*from\s*['"]@\/app\/_components\/AppInstallBanner['"]/
    );
    // JSX comments mention tags in prose; drop them before reading the order.
    const markup = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    const banner = markup.search(/<AppInstallBanner\s+locale=\{locale\}\s*\/>/);
    const ribbon = markup.search(/<EnvironmentRibbon\s*\/>/);
    const ribbonEnd = markup.indexOf('/>', ribbon) + 2;
    const nextElement = ribbonEnd + markup.slice(ribbonEnd).search(/<[A-Za-z]/);
    expect(ribbon).toBeGreaterThan(-1);
    expect(banner).toBe(nextElement);
  });
});
