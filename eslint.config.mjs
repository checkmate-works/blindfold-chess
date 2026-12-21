import { config as baseConfig } from "@blindfold-chess/eslint-config/base";
import { nextJsConfig } from "@blindfold-chess/eslint-config/next";
import { reactConfig } from "@blindfold-chess/eslint-config/react";
import { hoverUnderlineBan } from "@blindfold-chess/eslint-config/hover-underline-ban";
import { revalidatePathBan } from "@blindfold-chess/eslint-config/revalidate-path-ban";
import { clientIntlHooksBan } from "@blindfold-chess/eslint-config/client-intl-hooks-ban";
import { chessJsBan } from "@blindfold-chess/eslint-config/chess-js-ban";
import { directHapticsBan } from "@blindfold-chess/eslint-config/direct-haptics-ban";
import { streakPaidCouplingBan } from "@blindfold-chess/eslint-config/streak-paid-coupling-ban";
import { directLinkingBan } from "@blindfold-chess/eslint-config/direct-linking-ban";
import { layoutClassBan } from "@blindfold-chess/eslint-config/layout-class-ban";
import { onePlatformPropsBan } from "@blindfold-chess/eslint-config/one-platform-props-ban";
import { moveInputBan } from "@blindfold-chess/eslint-config/move-input-ban";
import { windowSizeBan } from "@blindfold-chess/eslint-config/window-size-ban";

/** @type {import("eslint").Linter.Config} */
export default [
    ...baseConfig,
    ...nextJsConfig.map((config) => ({
        ...config,
        files: ["apps/web/**/*.{js,jsx,ts,tsx}"],
    })),
    ...reactConfig.map((config) => ({
        ...config,
        files: ["apps/mobile/**/*.{js,jsx,ts,tsx}"],
    })),
    // Every ban a package config applies must also live in this root config:
    // lint-staged runs eslint from the repo root, and ESLint 9 resolves the
    // config from the cwd — without the rule here, `eslint --fix` on commit
    // strips the reason-annotated eslint-disable comments as unused
    // directives. Each ban owns its own `ban/*` rule name, so their order
    // does not matter (see packages/eslint-config/ban-plugin.js);
    // packages/eslint-config/test/bans.test.mjs checks both cwds.
    ...revalidatePathBan("apps/web/"),
    ...hoverUnderlineBan("apps/web/"),
    ...clientIntlHooksBan("apps/web/"),
    ...chessJsBan("apps/web/"),
    ...chessJsBan("apps/mobile/"),
    ...chessJsBan("packages/features/"),
    ...directHapticsBan("apps/mobile/"),
    ...streakPaidCouplingBan("apps/web/"),
    ...directLinkingBan("apps/mobile/"),
    ...windowSizeBan("apps/mobile/"),
    ...layoutClassBan("apps/mobile/"),
    ...onePlatformPropsBan("apps/mobile/"),
    ...moveInputBan("apps/mobile/"),
    // The root scripts run under Node, not in a browser or a bundler. Only the
    // two globals they use are declared, so that lint-staged (which lints
    // them from this config on commit) does not report `no-undef`.
    {
        files: ["scripts/**/*.mjs"],
        languageOptions: {
            globals: { process: "readonly", console: "readonly" },
        },
    },
    {
        ignores: [
            "apps/web/.next/**",
            "**/dist/**",
            "**/node_modules/**",
            // Worktrees for parallel Claude Code sessions: full checkouts of
            // other branches. ESLint walks the file system itself (it does not
            // consult .gitignore), so without this entry a lint run from the
            // repo root reports the other branches' in-progress code as errors
            // of the current tree.
            ".claude/worktrees/**",
        ],
    },
];
