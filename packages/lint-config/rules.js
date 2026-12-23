/**
 * The rules Oxlint runs, listed one by one.
 *
 * Oxlint's own `correctness` category is not enabled: its contents change
 * from version to version, so an upgrade would start or stop checks nobody
 * chose. A rule is on because it is named here.
 *
 * Names are Oxlint's: core rules bare, `typescript/`, `react/` (the rules of
 * hooks included) and `nextjs/` built in, `turbo/` from the ESLint plugin.
 */

/** Every linted file. */
export const commonRules = {
  "for-direction": "error",
  "no-array-constructor": "error",
  "no-async-promise-executor": "error",
  "no-case-declarations": "error",
  "no-compare-neg-zero": "error",
  "no-cond-assign": "error",
  "no-constant-binary-expression": "error",
  "no-constant-condition": "error",
  "no-control-regex": "error",
  "no-debugger": "error",
  "no-delete-var": "error",
  "no-dupe-else-if": "error",
  "no-duplicate-case": "error",
  "no-empty": "error",
  "no-empty-character-class": "error",
  "no-empty-pattern": "error",
  "no-empty-static-block": "error",
  "no-ex-assign": "error",
  "no-extra-boolean-cast": "error",
  "no-fallthrough": "error",
  "no-global-assign": "error",
  "no-invalid-regexp": "error",
  "no-irregular-whitespace": "error",
  "no-loss-of-precision": "error",
  "no-misleading-character-class": "error",
  "no-nonoctal-decimal-escape": "error",
  "no-prototype-builtins": "error",
  "no-regex-spaces": "error",
  "no-self-assign": "error",
  "no-shadow-restricted-names": "error",
  "no-sparse-arrays": "error",
  "no-unsafe-finally": "error",
  "no-unsafe-optional-chaining": "error",
  "no-unused-expressions": "error",
  "no-unused-labels": "error",
  "no-unused-private-class-members": "error",
  "no-useless-backreference": "error",
  "no-useless-catch": "error",
  "no-useless-escape": "error",
  "require-yield": "error",
  "typescript/ban-ts-comment": "error",
  "typescript/no-duplicate-enum-values": "error",
  "typescript/no-empty-object-type": "error",
  "typescript/no-explicit-any": "error",
  "typescript/no-extra-non-null-assertion": "error",
  "typescript/no-misused-new": "error",
  "typescript/no-namespace": "error",
  "typescript/no-non-null-asserted-optional-chain": "error",
  "typescript/no-require-imports": "error",
  "typescript/no-this-alias": "error",
  "typescript/no-unnecessary-type-constraint": "error",
  "typescript/no-unsafe-declaration-merging": "error",
  "typescript/no-unsafe-function-type": "error",
  "typescript/no-wrapper-object-types": "error",
  "typescript/prefer-as-const": "error",
  "typescript/prefer-namespace-keyword": "error",
  "typescript/triple-slash-reference": "error",
  "use-isnan": "error",
  "valid-typeof": "error",
  "no-unused-vars": [
    "error",
    { varsIgnorePattern: "^_", argsIgnorePattern: "^_" },
  ],
  "turbo/no-undeclared-env-vars": "warn",
  // Enforce `import type` for type-only imports. This is critical in
  // Next.js `"use server"` files, where mixed `import { type X, y }`
  // statements can leave value references for types after the Server
  // Actions transform, causing runtime `ReferenceError`s.
  "typescript/consistent-type-imports": [
    "error",
    {
      prefer: "type-imports",
      fixStyle: "separate-type-imports",
      disallowTypeAnnotations: false,
    },
  ],
  // Functions must not mutate their inputs (`props: true` also bans
  // assigning to a parameter's properties — the shape that has actually
  // slipped through review: `moves.sort(...)` on a passed array, grafting
  // nodes into a caller's tree). Deliberate in-place APIs (e.g. the
  // Sentry `beforeSend` scrubber) opt out per line with a reason.
  // Accumulator-style params conventionally named `acc`/`draft` and
  // React refs (`ref.current` writes) stay allowed.
  "no-param-reassign": [
    "error",
    {
      props: true,
      ignorePropertyModificationsFor: ["acc", "draft"],
      ignorePropertyModificationsForRegex: ["Refs?$", "^ref$"],
    },
  ],
};

/** TypeScript files only. */
export const typescriptRules = {
  "no-var": "error",
  "prefer-const": "error",
  "prefer-rest-params": "error",
  "prefer-spread": "error",
};

/** JavaScript files only: in TypeScript files the compiler reports these. */
export const javascriptRules = {
  "constructor-super": "error",
  "getter-return": "error",
  "no-class-assign": "error",
  "no-const-assign": "error",
  "no-dupe-class-members": "error",
  "no-dupe-keys": "error",
  "no-func-assign": "error",
  "no-import-assign": "error",
  "no-new-native-nonconstructor": "error",
  "no-obj-calls": "error",
  "no-redeclare": "error",
  "no-setter-return": "error",
  "no-this-before-super": "error",
  "no-undef": "error",
  "no-unreachable": "error",
  "no-unsafe-negation": "error",
  "no-with": "error",
};

/** Both apps. */
export const hooksRules = {
  // Named one by one, without the React Compiler's other rules (`refs`,
  // `purity`, `immutability`, ...), which report hundreds of places in code
  // that does not run under the compiler.
  "react/exhaustive-deps": "warn",
  "react/rules-of-hooks": "error",
  // An effect that sets state as soon as it runs renders the component
  // twice and shows one frame of the old state in between; resetting or
  // deriving state this way has also overwritten a value another code
  // path had just set. Derive the value while rendering, reset with a
  // `key`, or set it in the event handler that caused the change.
  "react/set-state-in-effect": "error",
};

/** apps/web. */
export const nextRules = {
  "nextjs/google-font-display": "warn",
  "nextjs/google-font-preconnect": "warn",
  "nextjs/inline-script-id": "error",
  "nextjs/next-script-for-ga": "warn",
  "nextjs/no-assign-module-variable": "error",
  "nextjs/no-async-client-component": "warn",
  "nextjs/no-before-interactive-script-outside-document": "warn",
  "nextjs/no-css-tags": "warn",
  "nextjs/no-document-import-in-page": "error",
  "nextjs/no-duplicate-head": "error",
  "nextjs/no-head-element": "warn",
  "nextjs/no-head-import-in-document": "error",
  "nextjs/no-html-link-for-pages": "error",
  "nextjs/no-img-element": "warn",
  "nextjs/no-page-custom-font": "warn",
  "nextjs/no-script-component-in-head": "error",
  "nextjs/no-styled-jsx-in-document": "warn",
  "nextjs/no-sync-scripts": "error",
  "nextjs/no-title-in-document-head": "warn",
  "nextjs/no-typos": "warn",
  "nextjs/no-unwanted-polyfillio": "warn",
  "no-unexpected-multiline": "error",
};

/** apps/mobile. */
export const reactNativeRules = {
  "react/display-name": "error",
  "react/jsx-key": "error",
  "react/jsx-no-comment-textnodes": "error",
  "react/jsx-no-duplicate-props": "error",
  "react/jsx-no-target-blank": "error",
  "react/jsx-no-undef": "error",
  "react/no-children-prop": "error",
  "react/no-danger-with-children": "error",
  "react/no-direct-mutation-state": "error",
  "react/no-find-dom-node": "error",
  "react/no-is-mounted": "error",
  "react/no-render-return-value": "error",
  "react/no-string-refs": "error",
  "react/no-unescaped-entities": "error",
  "react/no-unknown-property": "error",
  "react/require-render-return": "error",
};
