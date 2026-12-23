/**
 * Regression test for the lint bans: runs Oxlint over fixtures through the
 * REAL config and asserts which `ban/*` rules fire.
 *
 * It guards against a ban that silently stops applying, in either of two
 * ways. An override that sets the same rule name as an earlier one replaces
 * its options, and nothing reports it. And the bans run through Oxlint's
 * compatibility layer for ESLint plugins, which is alpha and may change in
 * any release. The cases below check that:
 *
 * - each ban fires where it applies and stays silent at its exceptions;
 * - a file that trips several bans reports every one of them (the collision
 *   itself);
 * - a disable for one ban is consumed, not reported as unused.
 *
 * The real disables in the repo need no test: an unused one is an error in
 * every `lint` run.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { chessJsBan } from "../chess-js-ban.js";
import { clientIntlHooksBan } from "../client-intl-hooks-ban.js";
import { directHapticsBan } from "../direct-haptics-ban.js";
import { directLinkingBan } from "../direct-linking-ban.js";
import { hoverUnderlineBan } from "../hover-underline-ban.js";
import { revalidatePathBan } from "../revalidate-path-ban.js";
import { streakPaidCouplingBan } from "../streak-paid-coupling-ban.js";
import { layoutClassBan } from "../layout-class-ban.js";
import { moveInputBan } from "../move-input-ban.js";
import { onePlatformPropsBan } from "../one-platform-props-ban.js";
import { windowSizeBan } from "../window-size-ban.js";

const ROOT_CONFIG = fileURLToPath(
  new URL("../../../oxlint.config.mts", import.meta.url),
);
const OXLINT = path.join(
  path.dirname(createRequire(import.meta.url).resolve("oxlint/package.json")),
  "bin/oxlint",
);

// Each fixture trips exactly one ban and is a complete, parseable module.
const REVALIDATE_PATH = `import { revalidatePath } from "next/cache";
export const a = revalidatePath;
`;
const CHESS_JS = `import { Chess } from "chess.js";
export const b = Chess;
`;
const INTL_HOOKS = `import { useTranslations, useLocale } from "next-intl";
export const c = [useTranslations, useLocale];
`;
const INTL_HOOKS_TYPE_ONLY = `import type { useTranslations } from "next-intl";
export type T = typeof useTranslations;
`;
const HOVER_UNDERLINE = `export const d = "text-sm hover:underline";
`;
const EXPO_HAPTICS = `import * as Haptics from "expo-haptics";
export const e = Haptics;
`;
const RN_VIBRATION = `import { Platform, Vibration } from "react-native";
export const f = [Platform, Vibration];
`;
const RN_VIBRATION_DEEP = `import Vibration from "react-native/Libraries/Vibration/Vibration";
export const g = Vibration;
`;
const BILLING_IMPORT = `import { getActiveSubscription } from "@/lib/billing/subscription";
export const s = getActiveSubscription;
`;
const GRANT_TYPES_IMPORT = `import { BENEFIT_TYPES } from "@/lib/db/data/grant-types";
export const b = BENEFIT_TYPES;
`;
const RN_WITHOUT_VIBRATION = `import { Platform } from "react-native";
export const h = Platform;
`;
const RN_LINKING = `import { Linking, Platform } from "react-native";
export const i = [Linking, Platform];
`;
const RN_LINKING_DEEP = `import Linking from "react-native/Libraries/Linking/Linking";
export const j = Linking;
`;
const EXPO_LINKING = `import * as Linking from "expo-linking";
export const k = Linking.createURL("auth-callback");
`;
const RN_LINKING_AND_VIBRATION = `import { Linking, Vibration } from "react-native";
export const l = [Linking, Vibration];
`;
const RN_WINDOW_DIMENSIONS = `import { Platform, useWindowDimensions } from "react-native";
export const m = [Platform, useWindowDimensions];
`;
const RN_DIMENSIONS = `import { Dimensions } from "react-native";
export const n = Dimensions.get("window");
`;
const RN_DIMENSIONS_DEEP = `import Dimensions from "react-native/Libraries/Utilities/Dimensions";
export const o = Dimensions;
`;
const RN_WINDOW_SIZE_AND_LINKING = `import { Linking, useWindowDimensions } from "react-native";
export const p = [Linking, useWindowDimensions];
`;
const LAYOUT_CLASS = `import { useContentWidth, useLayoutClass } from "../../layout";
export const lc = [useContentWidth, useLayoutClass];
`;
const LAYOUT_CLASS_DEEP = `import { layoutClassFor } from "../layout/layout-class";
export const ld = layoutClassFor;
`;
const LAYOUT_WITHOUT_CLASS = `import { useContentWidth } from "../../layout";
export const lw = useContentWidth;
`;
// One-platform props: each trips ban/one-platform-props on its own, and the
// written-for-both-platforms forms beside them trip nothing.
const BUTTON_INPUT = `import { ButtonInput, MoveHistory } from "../../../features/ai-game/components";
export const bi = [ButtonInput, MoveHistory];
`;
const BUTTON_INPUT_DEEP = `import { ButtonInput } from "../../../features/ai-game/components/ButtonInput";
export const bd = ButtonInput;
`;
const AI_GAME_COMPONENTS = `import { MoveHistory } from "../../../features/ai-game/components";
export const ac = MoveHistory;
`;
const VOICE_PANEL = `import { useVoicePanel } from "../../../features/voice-input/useVoicePanel";
export const vp = useVoicePanel;
`;
const VOICE_MOVE_INPUT = `import { useVoiceMoveInput } from "../../features/voice-input/useVoiceMoveInput";
export const vm = useVoiceMoveInput;
`;
const DOCK_MODE = `import * as mode from "../../../../features/move-input/input-dock-mode";
export const dm = mode;
`;
const DOCK_VOICE_FALLBACK = `import * as fallback from "../../../../features/move-input/use-dock-voice-fallback";
export const df = fallback;
`;
const DOCK_DEEP = `import { MoveInputDock } from "../../../../features/move-input/MoveInputDock";
export const dd = MoveInputDock;
`;
const MOVE_INPUT_INDEX = `import { MoveInputDock, useMoveInput } from "../../../../features/move-input";
export const mi = [MoveInputDock, useMoveInput];
`;
const LIVE_REGION_PROP = `export const lr = <Text accessibilityLiveRegion="polite">x</Text>;
`;
const LIVE_REGION_HOOK = `import { useLiveRegion } from "../lib/live-region";
export const LiveRegionText = ({ m }) => <Text {...useLiveRegion(m)}>{m}</Text>;
`;
const CLEAR_BUTTON_MODE = `export const cb = <TextInput clearButtonMode="while-editing" />;
`;
const ASCII_KEYBOARD_LITERAL = `export const ak = <TextInput keyboardType="ascii-capable" />;
`;
const ASCII_KEYBOARD_CONSTANT = `import { ASCII_KEYBOARD_TYPE } from "../lib/ascii-keyboard";
export const akc = <TextInput keyboardType={ASCII_KEYBOARD_TYPE} />;
`;
const HIDDEN_IOS_ONLY = `export const hi = <View accessibilityElementsHidden><Text>x</Text></View>;
`;
const HIDDEN_ANDROID_ONLY = `export const ha = <View importantForAccessibility="no-hide-descendants"><Text>x</Text></View>;
`;
const HIDDEN_BOTH = `export const hb = (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
  </View>
);
`;
// The pair is checked per element: a hidden parent does not excuse a child
// that hides on one platform only.
const HIDDEN_PAIR_ON_PARENT_ONLY = `export const hp = (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View accessibilityElementsHidden />
  </View>
);
`;
const IMPORTANT_NO_ALONE = `export const ino = <Icon accessible={false} importantForAccessibility="no" />;
`;
const ALL = [REVALIDATE_PATH, CHESS_JS, INTL_HOOKS, HOVER_UNDERLINE];

/** Prefix the fixture's first line with a disable for `rule`. */
function disabled(fixture, rule) {
  return `// oxlint-disable-next-line ${rule} -- fixture: deliberate use\n${fixture}`;
}

/** Concatenate fixtures, hoisting the imports so the module stays valid. */
function combine(...fixtures) {
  const lines = fixtures.flatMap((f) => f.trimEnd().split("\n"));
  return [
    ...lines.filter((l) => l.startsWith("import ")),
    ...lines.filter((l) => !l.startsWith("import ")),
    "",
  ].join("\n");
}

const CASES = {
  "apps/web": [
    // revalidatePath: everywhere under src/ except tests.
    ["src/lib/a.ts", REVALIDATE_PATH, ["ban/revalidate-path"]],
    ["src/lib/a.test.ts", REVALIDATE_PATH, []],
    ["src/lib/__tests__/a.ts", REVALIDATE_PATH, []],
    // chess.js: everywhere under src/, tests included (see chess-js-ban.js).
    ["src/lib/a.ts", CHESS_JS, ["ban/chess-js"]],
    ["src/lib/a.test.ts", CHESS_JS, ["ban/chess-js"]],
    ["src/lib/__tests__/a.ts", CHESS_JS, ["ban/chess-js"]],
    // next-intl hooks: everywhere under src/ except the wrappers; type-only
    // imports allowed.
    ["src/components/a.tsx", INTL_HOOKS, ["ban/client-intl-hooks"]],
    ["src/components/a.test.tsx", INTL_HOOKS, ["ban/client-intl-hooks"]],
    ["src/i18n/use-safe-translations.ts", INTL_HOOKS, []],
    ["src/i18n/use-safe-locale.ts", INTL_HOOKS, []],
    ["src/components/a.tsx", INTL_HOOKS_TYPE_ONLY, []],
    // hover:underline: src/app/ only, minus admin/ and link-classes.ts.
    ["src/app/[locale]/a.tsx", HOVER_UNDERLINE, ["ban/hover-underline"]],
    ["src/app/[locale]/a.test.tsx", HOVER_UNDERLINE, ["ban/hover-underline"]],
    ["src/app/admin/a.tsx", HOVER_UNDERLINE, []],
    ["src/app/[locale]/_lib/link-classes.ts", HOVER_UNDERLINE, []],
    ["src/components/a.tsx", HOVER_UNDERLINE, []],
    // Paid coupling: the streak modules only, tests included.
    ["src/lib/streak/a.ts", BILLING_IMPORT, ["ban/streak-paid-coupling"]],
    [
      "src/lib/streak/a.test.ts",
      GRANT_TYPES_IMPORT,
      ["ban/streak-paid-coupling"],
    ],
    [
      "src/app/[locale]/x/_components/StreakNote.tsx",
      BILLING_IMPORT,
      ["ban/streak-paid-coupling"],
    ],
    [
      "src/app/api/mobile/v1/streak/route.ts",
      GRANT_TYPES_IMPORT,
      ["ban/streak-paid-coupling"],
    ],
    ["src/lib/a.ts", BILLING_IMPORT, []],
    // The mobile-only one-platform-props ban does not reach web.
    ["src/components/a.tsx", LIVE_REGION_PROP, []],
    // The collision: one file tripping every ban reports every ban.
    [
      "src/app/[locale]/a.tsx",
      combine(...ALL),
      [
        "ban/chess-js",
        "ban/client-intl-hooks",
        "ban/hover-underline",
        "ban/revalidate-path",
      ],
    ],
    // ...and the revalidatePath test exemption lifts only that ban.
    [
      "src/app/[locale]/a.test.tsx",
      combine(...ALL),
      ["ban/chess-js", "ban/client-intl-hooks", "ban/hover-underline"],
    ],
  ],
  "apps/mobile": [
    ["src/a.ts", CHESS_JS, ["ban/chess-js"]],
    ["src/a.test.ts", CHESS_JS, ["ban/chess-js"]],
    // Vibration: everywhere under src/, tests included, except the haptics
    // module and its own test (see direct-haptics-ban.js).
    ["src/features/a.tsx", EXPO_HAPTICS, ["ban/direct-haptics"]],
    ["src/features/a.test.tsx", EXPO_HAPTICS, ["ban/direct-haptics"]],
    ["src/features/a.tsx", RN_VIBRATION, ["ban/direct-haptics"]],
    ["src/features/a.tsx", RN_VIBRATION_DEEP, ["ban/direct-haptics"]],
    ["src/features/a.tsx", RN_WITHOUT_VIBRATION, []],
    ["src/lib/haptics.ts", EXPO_HAPTICS, []],
    ["src/lib/haptics.test.ts", EXPO_HAPTICS, []],
    // Only that one module: a neighbour in src/lib is not exempt.
    ["src/lib/a.ts", EXPO_HAPTICS, ["ban/direct-haptics"]],
    // React Native's Linking: everywhere under src/, tests included, except
    // lib/web-pages.ts and its own test (see direct-linking-ban.js).
    ["src/features/a.tsx", RN_LINKING, ["ban/direct-linking"]],
    ["src/features/a.test.tsx", RN_LINKING, ["ban/direct-linking"]],
    ["src/features/a.tsx", RN_LINKING_DEEP, ["ban/direct-linking"]],
    ["src/lib/web-pages.ts", RN_LINKING, []],
    ["src/lib/web-pages.test.ts", RN_LINKING, []],
    ["src/lib/a.ts", RN_LINKING, ["ban/direct-linking"]],
    // expo-linking stays allowed (createURL for the OAuth redirect).
    ["src/auth/a.ts", EXPO_LINKING, []],
    // The window's size: everywhere under src/ except src/layout/, the
    // bottom sheet, the spotlight provider and tests (see
    // window-size-ban.js).
    ["src/features/a.tsx", RN_WINDOW_DIMENSIONS, ["ban/window-size"]],
    ["src/features/a.tsx", RN_DIMENSIONS, ["ban/window-size"]],
    ["src/features/a.tsx", RN_DIMENSIONS_DEEP, ["ban/window-size"]],
    ["src/components/a.tsx", RN_WINDOW_DIMENSIONS, ["ban/window-size"]],
    ["src/features/a.tsx", RN_WITHOUT_VIBRATION, []],
    ["src/layout/content-width.ts", RN_WINDOW_DIMENSIONS, []],
    ["src/layout/a.ts", RN_DIMENSIONS, []],
    ["src/components/BottomSheet.tsx", RN_WINDOW_DIMENSIONS, []],
    [
      "src/features/help/spotlight/SpotlightProvider.tsx",
      RN_WINDOW_DIMENSIONS,
      [],
    ],
    ["src/features/a.test.tsx", RN_WINDOW_DIMENSIONS, []],
    ["src/features/__tests__/a.test.ts", RN_DIMENSIONS, []],
    // Only those files: a neighbour of the spotlight provider is not exempt.
    [
      "src/features/help/spotlight/a.tsx",
      RN_WINDOW_DIMENSIONS,
      ["ban/window-size"],
    ],
    // The layout class: only src/layout/, the shared parts of
    // src/components/ and tests read it (see layout-class-ban.js).
    ["src/features/x/a.tsx", LAYOUT_CLASS, ["ban/layout-class"]],
    ["src/app/a.tsx", LAYOUT_CLASS_DEEP, ["ban/layout-class"]],
    ["src/features/x/a.tsx", LAYOUT_WITHOUT_CLASS, []],
    ["src/components/a.tsx", LAYOUT_CLASS_DEEP, []],
    ["src/layout/a.ts", LAYOUT_CLASS_DEEP, []],
    ["src/features/x/a.test.tsx", LAYOUT_CLASS, []],
    // Move input: a screen under src/app/ goes through useMoveInput and
    // MoveInputDock from the move-input index, not ButtonInput, the voice
    // hooks or the dock's modules (see move-input-ban.js).
    ["src/app/x/session.tsx", BUTTON_INPUT, ["ban/move-input"]],
    ["src/app/x/session.tsx", BUTTON_INPUT_DEEP, ["ban/move-input"]],
    ["src/app/x/session.tsx", VOICE_PANEL, ["ban/move-input"]],
    ["src/app/session.tsx", VOICE_MOVE_INPUT, ["ban/move-input"]],
    ["src/app/(s)/x/session.tsx", DOCK_MODE, ["ban/move-input"]],
    ["src/app/(s)/x/session.tsx", DOCK_VOICE_FALLBACK, ["ban/move-input"]],
    ["src/app/(s)/x/session.tsx", DOCK_DEEP, ["ban/move-input"]],
    ["src/app/(s)/x/session.tsx", MOVE_INPUT_INDEX, []],
    // The rest of the ai-game components index stays open to screens.
    ["src/app/x/session.tsx", AI_GAME_COMPONENTS, []],
    // Features may still use ButtonInput (help illustrations, keypad
    // practice) and the move-input module wires the voice hooks itself.
    ["src/features/puzzle/help.tsx", BUTTON_INPUT, []],
    ["src/features/move-input/useMoveInput.ts", VOICE_PANEL, []],
    // Every mobile ban in one file reports every one.
    [
      "src/a.ts",
      combine(CHESS_JS, EXPO_HAPTICS, RN_LINKING, RN_DIMENSIONS),
      [
        "ban/chess-js",
        "ban/direct-haptics",
        "ban/direct-linking",
        "ban/window-size",
      ],
    ],
    // The window-size and Linking bans both restrict react-native imports:
    // one import naming both reports both.
    [
      "src/a.ts",
      RN_WINDOW_SIZE_AND_LINKING,
      ["ban/direct-linking", "ban/window-size"],
    ],
    // The haptics and Linking bans both restrict react-native imports: one
    // import naming both reports both.
    [
      "src/a.ts",
      RN_LINKING_AND_VIBRATION,
      ["ban/direct-haptics", "ban/direct-linking"],
    ],
    // Props one platform ignores: everywhere under src/ except tests and,
    // for clearButtonMode, SearchField itself (see one-platform-props-ban.js).
    ["src/features/a.tsx", LIVE_REGION_PROP, ["ban/one-platform-props"]],
    ["src/features/a.tsx", LIVE_REGION_HOOK, []],
    ["src/components/a.tsx", CLEAR_BUTTON_MODE, ["ban/one-platform-props"]],
    ["src/components/SearchField.tsx", CLEAR_BUTTON_MODE, []],
    ["src/features/a.tsx", ASCII_KEYBOARD_LITERAL, ["ban/one-platform-props"]],
    ["src/features/a.tsx", ASCII_KEYBOARD_CONSTANT, []],
    ["src/features/a.tsx", HIDDEN_IOS_ONLY, ["ban/one-platform-props"]],
    ["src/features/a.tsx", HIDDEN_ANDROID_ONLY, ["ban/one-platform-props"]],
    ["src/features/a.tsx", HIDDEN_BOTH, []],
    [
      "src/features/a.tsx",
      HIDDEN_PAIR_ON_PARENT_ONLY,
      ["ban/one-platform-props"],
    ],
    ["src/features/a.tsx", IMPORTANT_NO_ALONE, []],
    ["src/features/a.test.tsx", LIVE_REGION_PROP, []],
    ["src/features/__tests__/a.tsx", HIDDEN_IOS_ONLY, []],
    // It sits beside the import bans: a file tripping both reports both.
    [
      "src/a.tsx",
      combine(EXPO_HAPTICS, CLEAR_BUTTON_MODE),
      ["ban/direct-haptics", "ban/one-platform-props"],
    ],
    // The apps/web bans do not reach mobile.
    ["src/a.tsx", combine(REVALIDATE_PATH, INTL_HOOKS, HOVER_UNDERLINE), []],
  ],
  "packages/features": [
    ["src/route-planner/a.ts", CHESS_JS, ["ban/chess-js"]],
    ["src/route-planner/__tests__/a.test.ts", CHESS_JS, ["ban/chess-js"]],
    ["src/chess-core/a.ts", CHESS_JS, []],
    ["src/chess-core/__tests__/a.test.ts", CHESS_JS, []],
  ],
};

// One disable per ban, in a file where that ban fires.
const DISABLE_CASES = {
  "apps/web": [
    ["src/lib/a.ts", REVALIDATE_PATH, "ban/revalidate-path"],
    ["src/lib/a.ts", CHESS_JS, "ban/chess-js"],
    ["src/components/a.tsx", INTL_HOOKS, "ban/client-intl-hooks"],
    ["src/app/[locale]/a.tsx", HOVER_UNDERLINE, "ban/hover-underline"],
    ["src/lib/streak/a.ts", BILLING_IMPORT, "ban/streak-paid-coupling"],
  ],
  "apps/mobile": [
    ["src/a.ts", CHESS_JS, "ban/chess-js"],
    ["src/a.ts", EXPO_HAPTICS, "ban/direct-haptics"],
    ["src/a.ts", RN_LINKING, "ban/direct-linking"],
    ["src/a.ts", RN_DIMENSIONS, "ban/window-size"],
    ["src/a.ts", LAYOUT_CLASS_DEEP, "ban/layout-class"],
    ["src/a.tsx", HIDDEN_ANDROID_ONLY, "ban/one-platform-props"],
    ["src/app/x/a.tsx", BUTTON_INPUT_DEEP, "ban/move-input"],
  ],
  "packages/features": [["src/route-planner/a.ts", CHESS_JS, "ban/chess-js"]],
};

/** @type {{ file: string, code: string, expected: string[], title: string }[]} */
const ALL_CASES = [
  ...Object.entries(CASES).flatMap(([pkg, cases]) =>
    cases.map(([file, code, expected]) => ({
      file: `${pkg}/${file}`,
      code,
      expected,
      title: `reports ${expected.join(" + ") || "nothing"}`,
    })),
  ),
  ...Object.entries(DISABLE_CASES).flatMap(([pkg, cases]) =>
    cases.map(([file, code, rule]) => ({
      file: `${pkg}/${file}`,
      code: disabled(code, rule),
      expected: [],
      title: `a ${rule} disable is consumed`,
    })),
  ),
];

/**
 * Splits the cases into trees in which no two share a path, so that one
 * Oxlint process checks a whole tree instead of a single fixture.
 */
function intoTrees(cases) {
  const trees = [];
  for (const testCase of cases) {
    let tree = trees.find((t) => !t.has(testCase.file));
    if (!tree) trees.push((tree = new Map()));
    tree.set(testCase.file, testCase);
  }
  return trees;
}

/**
 * Writes the tree under `dir`, laid out like the repository, and lints it
 * with the root config. A config's globs are relative to its own directory,
 * so the tree gets a config file that re-exports the real one.
 *
 * @returns {Promise<Map<string, string[]>>} per file, the `ban/*` rules
 *   reported (sorted, deduplicated), and the message of anything that is not
 *   a rule: a parse error or an unused directive.
 */
async function lintTree(dir, tree) {
  for (const { file, code } of tree.values()) {
    await mkdir(path.join(dir, path.dirname(file)), { recursive: true });
    await writeFile(path.join(dir, file), code);
  }
  await writeFile(
    path.join(dir, "oxlint.config.mts"),
    `export { default } from ${JSON.stringify(ROOT_CONFIG)};\n`,
  );
  const stdout = await new Promise((done) => {
    // Exits with 1 when it reports anything, which most trees do.
    execFile(
      process.execPath,
      [OXLINT, "-c", "oxlint.config.mts", "-f", "json"],
      { cwd: dir, maxBuffer: 16 * 1024 * 1024 },
      (_error, out, stderr) => done(out || stderr),
    );
  });
  let report;
  try {
    report = JSON.parse(stdout);
  } catch {
    throw new Error(`Oxlint printed no JSON report:\n${stdout}`);
  }
  assert.equal(
    report.number_of_files,
    tree.size + 1,
    "every fixture is linted",
  );
  const found = new Map([...tree.keys()].map((file) => [file, new Set()]));
  for (const { filename, code, message } of report.diagnostics) {
    const ban = /^ban\((.+)\)$/.exec(code ?? "");
    if (ban) found.get(filename)?.add(`ban/${ban[1]}`);
    else if (!code) found.get(filename)?.add(message);
  }
  return new Map([...found].map(([file, set]) => [file, [...set].sort()]));
}

describe("bans through the root config", () => {
  let dir;
  const results = new Map();

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "bans-"));
    await Promise.all(
      intoTrees(ALL_CASES).map(async (tree, i) => {
        const found = await lintTree(path.join(dir, String(i)), tree);
        for (const [file, testCase] of tree)
          results.set(testCase, found.get(file));
      }),
    );
  });
  after(() => rm(dir, { recursive: true, force: true }));

  for (const testCase of ALL_CASES) {
    it(`${testCase.file}: ${testCase.title}`, () => {
      assert.deepEqual(results.get(testCase), testCase.expected);
    });
  }
});

describe("ban modules", () => {
  // Every ban's overrides may set only its own `ban/*` rule. Setting a
  // shared rule name (`no-restricted-imports`, `no-restricted-syntax`, ...)
  // from a ban is what made bans overwrite each other.
  const BANS = {
    "ban/revalidate-path": revalidatePathBan,
    "ban/chess-js": chessJsBan,
    "ban/client-intl-hooks": clientIntlHooksBan,
    "ban/hover-underline": hoverUnderlineBan,
    "ban/direct-haptics": directHapticsBan,
    "ban/streak-paid-coupling": streakPaidCouplingBan,
    "ban/direct-linking": directLinkingBan,
    "ban/window-size": windowSizeBan,
    "ban/layout-class": layoutClassBan,
    "ban/one-platform-props": onePlatformPropsBan,
    "ban/move-input": moveInputBan,
  };
  for (const [rule, ban] of Object.entries(BANS)) {
    it(`${rule}: its configs set only ${rule}`, () => {
      const ruleNames = new Set(
        ban("").flatMap((config) => Object.keys(config.rules ?? {})),
      );
      assert.deepEqual([...ruleNames], [rule]);
    });
  }
});
