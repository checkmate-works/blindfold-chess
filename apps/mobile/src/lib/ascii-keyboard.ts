import { Platform, type KeyboardTypeOptions } from "react-native";

/**
 * The `keyboardType` of a field that takes only ASCII letters and digits,
 * such as a move in algebraic notation, on both platforms.
 *
 * iOS has `"ascii-capable"`, which keeps the English layout even when the
 * player's own keyboard is Japanese. Android has no such value and quietly
 * falls back to the default keyboard for it, so a Japanese IME opens in
 * kana. Android's nearest equivalent is `"visible-password"`: an
 * alphanumeric keyboard without suggestions, in the Latin layout under a
 * Japanese IME too. The characters stay visible because the field does not
 * set `secureTextEntry`; the value names only the keyboard.
 *
 * It is a constant rather than a value written at each field so that the
 * next ASCII field cannot carry one platform's half. The lint ban
 * `ban/one-platform-props` rejects a bare `keyboardType="ascii-capable"`
 * and points here.
 */
export const ASCII_KEYBOARD_TYPE: KeyboardTypeOptions =
  Platform.OS === "android" ? "visible-password" : "ascii-capable";
