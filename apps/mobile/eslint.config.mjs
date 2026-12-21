import { reactConfig } from "@blindfold-chess/eslint-config/react";
import { chessJsBan } from "@blindfold-chess/eslint-config/chess-js-ban";
import { directHapticsBan } from "@blindfold-chess/eslint-config/direct-haptics-ban";
import { directLinkingBan } from "@blindfold-chess/eslint-config/direct-linking-ban";
import { layoutClassBan } from "@blindfold-chess/eslint-config/layout-class-ban";
import { moveInputBan } from "@blindfold-chess/eslint-config/move-input-ban";
import { onePlatformPropsBan } from "@blindfold-chess/eslint-config/one-platform-props-ban";
import { windowSizeBan } from "@blindfold-chess/eslint-config/window-size-ban";

/** @type {import("eslint").Linter.Config} */
export default [
  ...reactConfig,
  ...chessJsBan(),
  ...directHapticsBan(),
  ...directLinkingBan(),
  ...windowSizeBan(),
  ...layoutClassBan(),
  ...onePlatformPropsBan(),
  ...moveInputBan(),
  {
    files: ["plugins/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    files: ["index.js", "polyfill.js"],
    languageOptions: {
      globals: {
        require: "readonly",
        global: "readonly",
      },
    },
  },
];
