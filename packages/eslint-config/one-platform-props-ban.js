import { banPlugins } from "./ban-plugin.js";

const LIVE_REGION_MESSAGE =
  "accessibilityLiveRegion is Android-only: iOS has no live regions and VoiceOver ignores it, so the region is silent there. Spread the props returned by useLiveRegion(message) from apps/mobile/src/lib/live-region.ts instead; it marks the region for Android and announces the message to VoiceOver on iOS.";

const CLEAR_BUTTON_MESSAGE =
  "clearButtonMode is iOS-only: Android draws no clear button for it, so the field cannot be emptied there with one tap. Use SearchField from apps/mobile/src/components/SearchField.tsx, which keeps the system's button on iOS and draws one on Android.";

const ASCII_KEYBOARD_MESSAGE =
  'keyboardType="ascii-capable" is iOS-only: Android does not know it and opens the default keyboard, which under a Japanese IME types kana. Use ASCII_KEYBOARD_TYPE from apps/mobile/src/lib/ascii-keyboard.ts, which is "visible-password" (an alphanumeric keyboard without suggestions) on Android.';

const HIDDEN_ON_IOS_ONLY_MESSAGE =
  'accessibilityElementsHidden hides the view from VoiceOver only; Android\'s TalkBack still reads it. Write importantForAccessibility="no-hide-descendants" beside it on the same element.';

const HIDDEN_ON_ANDROID_ONLY_MESSAGE =
  'importantForAccessibility="no-hide-descendants" hides the view from TalkBack only; iOS\'s VoiceOver still reads it. Write accessibilityElementsHidden beside it on the same element.';

/**
 * Lint-ban on React Native props that only one platform reads, written in
 * apps/mobile without what the other platform needs.
 *
 * Each of these is a valid prop with a correct type, so TypeScript accepts
 * it, and the platform it is not for ignores it without a warning: the bug
 * is a screen reader that stays silent, a field with no clear button or a
 * keyboard in the wrong script, on one platform only. The component tests
 * cannot see it either, because they mock `react-native` and never render
 * through either platform. A lint rule is the one check that reads the
 * props as written, so the ban sends each case to the shared part that
 * covers both platforms:
 *
 * - `accessibilityLiveRegion` (Android) → the `useLiveRegion` hook, which
 *   also announces to VoiceOver.
 * - `clearButtonMode` (iOS) → `SearchField`, which draws the clear button
 *   on Android. That component's own file is exempt: it is where the prop
 *   is written for iOS.
 * - `keyboardType="ascii-capable"` (iOS) → `ASCII_KEYBOARD_TYPE`, which
 *   picks Android's equivalent.
 * - `accessibilityElementsHidden` (iOS) and
 *   `importantForAccessibility="no-hide-descendants"` (Android) must stand
 *   together on one element. No shared constant or wrapper replaces them:
 *   some thirty elements already write the pair, and rewriting them would
 *   buy nothing, so the rule checks the pair instead.
 *   `importantForAccessibility="no"` alone stays allowed: it is how an icon
 *   beside `accessible={false}` is kept out of Android's focus order, not a
 *   way to hide a subtree.
 *
 * The rule is core `no-restricted-syntax` registered as
 * `ban/one-platform-props` (see `ban-plugin.js` for why each ban has its
 * own rule name). It must be active in both configs that lint the app:
 * `apps/mobile/eslint.config.mjs` (editor / `pnpm lint`, cwd = the package)
 * and the repo-root `eslint.config.mjs` (lint-staged pre-commit, cwd =
 * root). Tests are exempt: their stand-ins for React Native components may
 * pass any prop through.
 *
 * @param {string} prefix - file-glob prefix to scope the entries when linting
 *   from a cwd above the package (pass `'apps/mobile/'` in the root config).
 */
export function onePlatformPropsBan(prefix = "") {
  return [
    {
      files: [`${prefix}src/**/*.{ts,tsx}`],
      ignores: [
        `${prefix}src/**/*.test.{ts,tsx}`,
        `${prefix}src/**/__tests__/**`,
        `${prefix}src/components/SearchField.tsx`,
      ],
      plugins: banPlugins,
      rules: {
        "ban/one-platform-props": [
          "error",
          {
            selector: "JSXAttribute[name.name='accessibilityLiveRegion']",
            message: LIVE_REGION_MESSAGE,
          },
          {
            selector: "JSXAttribute[name.name='clearButtonMode']",
            message: CLEAR_BUTTON_MESSAGE,
          },
          {
            selector:
              "JSXAttribute[name.name='keyboardType'][value.value='ascii-capable']",
            message: ASCII_KEYBOARD_MESSAGE,
          },
          {
            selector:
              "JSXOpeningElement:has(> JSXAttribute[name.name='accessibilityElementsHidden']):not(:has(> JSXAttribute[name.name='importantForAccessibility']))",
            message: HIDDEN_ON_IOS_ONLY_MESSAGE,
          },
          {
            selector:
              "JSXOpeningElement:has(> JSXAttribute[name.name='importantForAccessibility'][value.value='no-hide-descendants']):not(:has(> JSXAttribute[name.name='accessibilityElementsHidden']))",
            message: HIDDEN_ON_ANDROID_ONLY_MESSAGE,
          },
        ],
      },
    },
  ];
}
