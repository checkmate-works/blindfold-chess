import {
  CelebrationIcon,
  CorrectIcon,
  IncorrectIcon,
  MedalIcon,
  SideMarkerIcon,
  TrophyIcon,
  WarningIcon,
} from "@blindfold-chess/icons";
import type { MedalRank, SideMarkerSide } from "@blindfold-chess/icons";
import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { View } from "react-native";

import { useTheme } from "../theme";

/**
 * The `@blindfold-chess/icons` icons whose colour is their meaning (a
 * verdict's green or red, a side's light or dark disc, a medal's metal), painted in the
 * theme's colours: the web's `ToneIcons`. They replace emoji (✅❌⚠🎉🏆⚪⚫,
 * ○●), which the system draws in its own colours and its own size.
 *
 * Each is hidden from screen readers: the words beside it say the same.
 */

type MarkProps = {
  size?: number;
  style?: StyleProp<ViewStyle>;
};

function Hidden({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={style}
    >
      {children}
    </View>
  );
}

/** 🎉: a party popper. */
export function CelebrationMark({ size = 20, style }: MarkProps) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <CelebrationIcon
        size={size}
        color={colors.celebrationCone}
        secondaryColor={colors.celebrationConfetti}
        tertiaryColor={colors.celebrationStreamer}
      />
    </Hidden>
  );
}

/** 🏆: a gold cup on a deeper gold foot. */
export function TrophyMark({ size = 20, style }: MarkProps) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <TrophyIcon
        size={size}
        color={colors.podiumGold}
        secondaryColor={colors.podiumGoldDeep}
      />
    </Hidden>
  );
}

/** 🥇🥈🥉: a gold, silver or bronze medal with its numeral. */
export function MedalMark({
  rank,
  size = 20,
  style,
}: MarkProps & { rank: MedalRank }) {
  const { colors } = useTheme();
  const metal = {
    1: [colors.podiumGold, colors.podiumGoldDeep],
    2: [colors.podiumSilver, colors.podiumSilverDeep],
    3: [colors.podiumBronze, colors.podiumBronzeDeep],
  }[rank];
  return (
    <Hidden style={style}>
      <MedalIcon
        rank={rank}
        size={size}
        color={metal[0]}
        secondaryColor={colors.medalRibbon}
        tertiaryColor={metal[1]}
      />
    </Hidden>
  );
}

/** ○● / ⚪⚫: White's light disc or Black's dark one, outlined. */
export function SideMark({
  side,
  size = 14,
  style,
}: MarkProps & { side: SideMarkerSide }) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <SideMarkerIcon
        side={side}
        size={size}
        color={colors.foreground}
        secondaryColor={side === "w" ? colors.sideWhite : colors.sideBlack}
      />
    </Hidden>
  );
}

/** ✅: a white tick on a green disc (right, legal). */
export function CorrectMark({ size = 16, style }: MarkProps) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <CorrectIcon
        size={size}
        color={colors.success}
        tertiaryColor={colors.successForeground}
      />
    </Hidden>
  );
}

/** ❌: a white cross on a red disc (wrong, illegal). */
export function IncorrectMark({ size = 16, style }: MarkProps) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <IncorrectIcon
        size={size}
        color={colors.destructive}
        tertiaryColor={colors.destructiveForeground}
      />
    </Hidden>
  );
}

/** ⚠: an exclamation mark in an amber triangle. */
export function WarningMark({ size = 16, style }: MarkProps) {
  const { colors } = useTheme();
  return (
    <Hidden style={style}>
      <WarningIcon
        size={size}
        color={colors.warning}
        tertiaryColor={colors.warningMark}
      />
    </Hidden>
  );
}
