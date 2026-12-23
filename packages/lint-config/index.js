import { fileURLToPath } from "node:url";

import { chessJsBan } from "./chess-js-ban.js";
import { clientIntlHooksBan } from "./client-intl-hooks-ban.js";
import { directHapticsBan } from "./direct-haptics-ban.js";
import { directLinkingBan } from "./direct-linking-ban.js";
import { hoverUnderlineBan } from "./hover-underline-ban.js";
import { layoutClassBan } from "./layout-class-ban.js";
import { moveInputBan } from "./move-input-ban.js";
import { onePlatformPropsBan } from "./one-platform-props-ban.js";
import { revalidatePathBan } from "./revalidate-path-ban.js";
import {
  commonRules,
  hooksRules,
  javascriptRules,
  nextRules,
  reactNativeRules,
  typescriptRules,
} from "./rules.js";
import { streakPaidCouplingBan } from "./streak-paid-coupling-ban.js";
import { windowSizeBan } from "./window-size-ban.js";

const WEB = "apps/web/";
const MOBILE = "apps/mobile/";
const FEATURES = "packages/features/";

/**
 * The repository's one Oxlint config, exported by `oxlint.config.mts` at the
 * root. Globs are relative to that file, so the result is the same from every
 * working directory: the packages' `lint` scripts pass it with `-c`, and
 * lint-staged and editors find it at the root.
 *
 * The plugins under `jsPlugins` are ESLint plugins that Oxlint runs through a
 * compatibility layer it calls alpha and does not cover with semver. An
 * upgrade of Oxlint can therefore break the `ban/*` rules;
 * `test/bans.test.mjs` runs every ban through this config to notice.
 *
 * @type {import("oxlint").OxlintConfig}
 */
export default {
  plugins: ["react", "typescript", "nextjs"],
  jsPlugins: [
    {
      name: "ban",
      specifier: fileURLToPath(new URL("./ban-plugin.js", import.meta.url)),
    },
    {
      name: "turbo",
      specifier: fileURLToPath(import.meta.resolve("eslint-plugin-turbo")),
    },
  ],
  categories: { correctness: "off" },
  options: {
    // An error, because an unused disable is also what a rule that silently
    // stopped running leaves behind.
    reportUnusedDisableDirectives: "error",
  },
  ignorePatterns: [
    // Worktrees for parallel Claude Code sessions: full checkouts of other
    // branches, whose in-progress code is not part of this tree.
    ".claude/worktrees/**",
    "**/dist/**",
    "apps/web/.next/**",
    "apps/web/out/**",
    "apps/web/build/**",
    // Written by `supabase start`: bundled, minified copies of the edge
    // runtime's entrypoint.
    "apps/web/supabase/.temp/**",
    "apps/web/public/stockfish.js",
    "apps/mobile/metro.config.js",
    "apps/mobile/babel.config.js",
  ],
  rules: commonRules,
  overrides: [
    { files: ["**/*.{ts,tsx,mts,cts}"], rules: typescriptRules },
    {
      // Configs, scripts and Expo plugins, all run by Node.
      files: ["**/*.{js,jsx,mjs,cjs}"],
      env: { node: true },
      rules: javascriptRules,
    },
    { files: ["apps/**"], rules: hooksRules },
    { files: [`${WEB}**`], rules: nextRules },
    {
      // Rendered to a PNG by `next/og`, which draws a plain `<img>` and has
      // no `next/image`.
      files: [`${WEB}src/app/**/{opengraph,twitter}-image.tsx`],
      rules: { "nextjs/no-img-element": "off" },
    },
    { files: [`${MOBILE}**`], rules: reactNativeRules },
    {
      files: [`${MOBILE}plugins/*.cjs`],
      rules: { "typescript/no-require-imports": "off" },
    },
    ...revalidatePathBan(WEB),
    ...hoverUnderlineBan(WEB),
    ...clientIntlHooksBan(WEB),
    ...streakPaidCouplingBan(WEB),
    ...chessJsBan(WEB),
    ...chessJsBan(MOBILE),
    ...chessJsBan(FEATURES),
    ...directHapticsBan(MOBILE),
    ...directLinkingBan(MOBILE),
    ...windowSizeBan(MOBILE),
    ...layoutClassBan(MOBILE),
    ...onePlatformPropsBan(MOBILE),
    ...moveInputBan(MOBILE),
  ],
};
