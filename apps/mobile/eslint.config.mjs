import { reactConfig } from "@blindfold-chess/eslint-config/react";
import { chessJsBan } from "@blindfold-chess/eslint-config/chess-js-ban";
import { directHapticsBan } from "@blindfold-chess/eslint-config/direct-haptics-ban";
import { directLinkingBan } from "@blindfold-chess/eslint-config/direct-linking-ban";

/** @type {import("eslint").Linter.Config} */
export default [
  ...reactConfig,
  ...chessJsBan(),
  ...directHapticsBan(),
  ...directLinkingBan(),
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
