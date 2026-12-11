import js from "@eslint/js";
import turboPlugin from "eslint-plugin-turbo";
import tseslint from "typescript-eslint";
import nextPlugin from "@next/eslint-plugin-next";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";

import { config as baseConfig } from "./base.js";

export const nextJsConfig = [
  ...baseConfig,
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      "@next/next": nextPlugin,
      react: reactPlugin,
      "react-hooks": reactHooksPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      // Named one by one rather than spread from the plugin's `recommended`
      // set: from v6 that set also turns on every React Compiler rule
      // (`refs`, `purity`, `immutability`, ...), which report hundreds of
      // places in code that does not run under the compiler.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      // An effect that sets state as soon as it runs renders the component
      // twice and shows one frame of the old state in between; resetting or
      // deriving state this way has also overwritten a value another code
      // path had just set. Derive the value while rendering, reset with a
      // `key`, or set it in the event handler that caused the change.
      "react-hooks/set-state-in-effect": "error",
    },
  },
  {
    plugins: {
      turbo: turboPlugin,
    },
    rules: {
      "turbo/no-undeclared-env-vars": "warn",
    },
  },
  {
    ignores: ["dist/**"],
  },
];
