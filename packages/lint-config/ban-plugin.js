import { builtinRules } from "eslint/use-at-your-own-risk";
import tseslint from "typescript-eslint";

/**
 * The plugin every project-specific lint ban registers its rule under, so
 * that each ban owns a rule name no other override sets.
 *
 * ## Why the bans do not use `no-restricted-imports` directly
 *
 * A rule's options are not merged across config objects: when two overrides
 * that match the same file both set `no-restricted-imports`, the later one's
 * options replace the earlier one's wholesale. Two bans built on the same
 * core rule therefore cannot coexist over the same files — adding the second
 * silently deletes the first. That happened once already: adding the
 * chess.js ban to apps/web dropped the `revalidatePath` ban, and the only
 * symptom was its reason-annotated disable comments turning into "unused
 * directive" warnings. The same trap applies to every other option-carrying
 * rule, and to the `"off"` that a ban sets for its own exceptions — turning
 * the shared core rule off for test files would also have turned off every
 * other ban that rode on it there.
 *
 * Registering one rule implementation under a ban-specific name removes the
 * collision by construction: each ban has its own `files`, `excludeFiles`,
 * options and `"off"` exceptions, and the order of the bans stops mattering.
 * The disable comment names the ban it lifts
 * (`oxlint-disable-next-line ban/revalidate-path -- …`), so a disable for one
 * ban can no longer swallow another ban on the same line either.
 *
 * ## Why ESLint is a dependency when only Oxlint runs
 *
 * Oxlint loads this file through its ESLint-compatible plugin interface, and
 * the implementations are ESLint's own: Oxlint cannot register its built-in
 * `no-restricted-imports` under a second name, and has no
 * `no-restricted-syntax` at all. Nothing here runs the `eslint` command.
 *
 * This package pins `typescript` to the alias
 * `npm:@typescript/typescript6@^6.0.2` for the same reason. Every other
 * workspace runs TypeScript 7, under which typescript-eslint throws at
 * require time (`typescript-eslint does not support TS 7.0.`). pnpm's peer
 * resolution hands the alias to typescript-eslint and to nothing else. Keep
 * it here: in an app it would make `next build` fail, because Next resolves
 * `typescript/bin/tsc` and the alias ships `bin/tsc6` instead. Remove it once
 * typescript-eslint accepts TypeScript 7 as a peer.
 *
 * ## Adding a ban
 *
 * Add a rule here under a new name, put the ban's overrides in its own
 * `*-ban.js` module that sets only `ban/<that name>`, and list it in
 * `index.js`. Never set the underlying core rule name from a ban.
 * `test/bans.test.mjs` lints fixtures through the real config and fails if
 * any ban stops firing or a disable goes unused.
 */
export const banPlugin = {
  meta: { name: "@blindfold-chess/lint-config/ban" },
  rules: {
    "revalidate-path": builtinRules.get("no-restricted-imports"),
    "chess-js": builtinRules.get("no-restricted-imports"),
    // typescript-eslint's extension rule: it supports `allowTypeImports`,
    // which the core rule lacks (see client-intl-hooks-ban.js).
    "client-intl-hooks": tseslint.plugin.rules["no-restricted-imports"],
    "hover-underline": builtinRules.get("no-restricted-syntax"),
    "direct-haptics": builtinRules.get("no-restricted-imports"),
    "streak-paid-coupling": builtinRules.get("no-restricted-imports"),
    "direct-linking": builtinRules.get("no-restricted-imports"),
    "window-size": builtinRules.get("no-restricted-imports"),
    "layout-class": builtinRules.get("no-restricted-imports"),
    "one-platform-props": builtinRules.get("no-restricted-syntax"),
    "move-input": builtinRules.get("no-restricted-imports"),
  },
};

// Oxlint loads a plugin module by its default export.
export default banPlugin;
