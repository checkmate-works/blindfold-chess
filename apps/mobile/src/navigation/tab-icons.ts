import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { SymbolViewProps } from "expo-symbols";

/** A symbol name, as `SymbolView` takes it on iOS. */
type SFSymbol = Extract<SymbolViewProps["name"], string>;

export type TabIcon = {
  /** The SF Symbol iOS draws: outlined, and filled while the tab is selected. */
  sf: { default: SFSymbol; selected: SFSymbol };
  /** Android has no symbol set in the OS, so it draws this icon font glyph. */
  material: keyof typeof MaterialCommunityIcons.glyphMap;
};

/**
 * Each bottom tab's icon, read by the tab bar (`app/(tabs)/_layout.tsx`) and
 * by anything that stands for a tab elsewhere (the introduction's slides,
 * whose answers are the Dojo, Play, Practice and Mypage tabs). The tab bar
 * is drawn by the OS, so its icons cannot be reused as components; keeping
 * the names in one table is what keeps the two pictures the same on both
 * platforms.
 */
export const TAB_ICONS = {
  home: {
    sf: { default: "house", selected: "house.fill" },
    material: "home-variant",
  },
  // The martial-arts figure has no filled variant.
  dojo: {
    sf: { default: "figure.martial.arts", selected: "figure.martial.arts" },
    material: "karate",
  },
  play: {
    sf: { default: "flag.2.crossed", selected: "flag.2.crossed.fill" },
    material: "chess-knight",
  },
  practice: {
    sf: { default: "dumbbell", selected: "dumbbell.fill" },
    material: "dumbbell",
  },
  mypage: {
    sf: { default: "person", selected: "person.fill" },
    material: "account-outline",
  },
} as const satisfies Record<string, TabIcon>;
